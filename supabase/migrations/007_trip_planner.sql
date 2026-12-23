-- AI trip planner. Only for projects created before this was in schema.sql.
-- Safe to run more than once.
begin;

alter type public.report_target add value if not exists 'itinerary';
alter type public.report_target add value if not exists 'planner_message';
alter type public.report_reason add value if not exists 'unsafe';

-- ---------- Tables ----------

-- Every plan the AI makes is a new row, so the host can go back to an older one. The crew sees the shared one.
delete from public.itineraries where ride_id is null;
alter table public.itineraries alter column ride_id set not null;
alter table public.itineraries drop column if exists prompt;      -- the crew may not read the host's messages
alter table public.itineraries drop column if exists tokens_used; -- now in ai_usage
alter table public.itineraries add column if not exists shared_at timestamptz;
drop index if exists public.itineraries_ride_idx;
create index if not exists itineraries_ride_created_idx on public.itineraries (ride_id, created_at desc);
create unique index if not exists itineraries_one_shared_idx on public.itineraries (ride_id) where shared_at is not null;

-- The host's chat with the planner. Only the host can read it.
create table if not exists public.planner_messages (
  id            uuid primary key default gen_random_uuid(),
  ride_id       uuid not null references public.rides (id) on delete cascade,
  role          text not null check (role in ('user', 'assistant')),
  kind          text not null check (kind in ('plan', 'question', 'answer', 'off_topic')),
  body          text not null check (char_length(body) between 1 and 1500),
  answers       uuid unique references public.planner_messages (id) on delete cascade, -- the message this replies to
  itinerary_id  uuid references public.itineraries (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists planner_messages_ride_idx on public.planner_messages (ride_id, created_at desc);

-- What every AI call cost. For the daily limit and for looking back. Only the backend can read it.
create table if not exists public.ai_usage (
  id          bigint generated always as identity primary key,
  user_id     uuid references public.profiles (id) on delete set null,
  ride_id     uuid references public.rides (id) on delete set null,
  model       text not null,
  tokens_in   integer not null,
  tokens_out  integer not null,
  usd         numeric(10, 7) not null,
  ok          boolean not null, -- false: no answer, or one that couldn't be used
  created_at  timestamptz not null default now()
);
create index if not exists ai_usage_created_idx on public.ai_usage (created_at);

-- Answers of the free place searches, so the same place is never asked for twice.
create table if not exists public.place_cache (
  key       text primary key check (char_length(key) <= 200),
  places    jsonb not null,
  found_at  timestamptz not null default now()
);

alter table public.rider_private alter column ai_credits_remaining set default 20;
alter table public.rider_private add column if not exists ai_credits_month date; -- the month they are for
alter table public.rider_private add column if not exists ai_busy_until timestamptz; -- one message at a time
alter table public.rider_private add column if not exists ai_failures integer not null default 0; -- on ai_failed_on
alter table public.rider_private add column if not exists ai_failed_on date;

-- ---------- Functions ----------

create or replace function private.ai_monthly_credits()
returns integer language sql immutable set search_path = '' as $$ select 20 $$;

create or replace function private.india_month()
returns date language sql stable set search_path = '' as $$
  select date_trunc('month', now() at time zone 'Asia/Kolkata')::date;
$$;

-- The rider's credits this month. They fill up again by themselves on the 1st.
create or replace function public.my_ai_credits()
returns table (remaining integer, monthly integer, resets_on date)
language sql stable security definer set search_path = '' as $$
  select
    case when rp.ai_credits_month = private.india_month() then rp.ai_credits_remaining else private.ai_monthly_credits() end,
    private.ai_monthly_credits(),
    (private.india_month() + interval '1 month')::date
  from public.rider_private rp where rp.user_id = (select auth.uid());
$$;

-- What the app needs to show an answer.
create or replace function private.ai_turn_result(p_user_id uuid, p_message_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'message', to_jsonb(q),
    'reply', to_jsonb(a),
    'itinerary', (select to_jsonb(i) from public.itineraries i where i.id = a.itinerary_id),
    'credits', (select rp.ai_credits_remaining from public.rider_private rp where rp.user_id = p_user_id)
  )
  from public.planner_messages q join public.planner_messages a on a.answers = q.id
  where q.id = p_message_id;
$$;

drop function if exists public.consume_ai_credit(uuid);
drop function if exists public.refund_ai_credit(uuid);

-- Before asking the AI: may this rider ask, and is there budget? Takes a credit and hands over what the AI needs.
create or replace function public.start_ai_turn(p_user_id uuid, p_ride_id uuid, p_message_id uuid, p_daily_usd numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_ride public.rides;
  v_rider public.rider_private;
  v_result jsonb;
begin
  select * into v_ride from public.rides where id = p_ride_id;
  if not found then
    raise exception 'Ride not found' using errcode = 'P0002';
  end if;
  if v_ride.host_id <> p_user_id then
    raise exception 'Only the host can plan this ride' using errcode = 'P0001';
  end if;

  select * into v_rider from public.rider_private where user_id = p_user_id for update; -- one at a time
  v_result := private.ai_turn_result(p_user_id, p_message_id);
  if (v_result -> 'message' ->> 'ride_id')::uuid = p_ride_id then
    return jsonb_build_object('state', 'done', 'result', v_result);
  end if;
  if exists (select 1 from public.planner_messages where id = p_message_id) then
    raise exception 'This message belongs to another ride' using errcode = 'P0001';
  end if;
  if v_ride.status not in ('open', 'active') or coalesce(v_ride.ends_at, v_ride.starts_at + interval '12 hours') < now() then
    raise exception 'This ride is over, so it can’t be planned any more' using errcode = 'P0001';
  end if;
  if v_rider.ai_busy_until > now() then
    return jsonb_build_object('state', 'busy');
  end if;
  if v_rider.ai_credits_month is distinct from private.india_month() then
    v_rider.ai_credits_remaining := private.ai_monthly_credits();
  end if;
  if v_rider.ai_credits_remaining < 1 then
    return jsonb_build_object('state', 'no_credits');
  end if;
  if (
    select coalesce(sum(u.usd), 0) from public.ai_usage u
    where u.created_at >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'
  ) >= p_daily_usd then
    return jsonb_build_object('state', 'paused');
  end if;

  update public.rider_private set
    ai_credits_remaining = v_rider.ai_credits_remaining - 1,
    ai_credits_month = private.india_month(),
    ai_busy_until = now() + interval '4 minutes' -- in case the backend stops halfway
  where user_id = p_user_id;

  return jsonb_build_object(
    'state', 'go',
    'ride', to_jsonb(v_ride) - 'route' - 'start_location',
    'riders', (select count(*) from public.ride_members where ride_id = p_ride_id),
    'bike', (select bike_model from public.profiles where id = p_user_id),
    'plan', (select content from public.itineraries where ride_id = p_ride_id order by created_at desc limit 1),
    'history', (
      select coalesce(jsonb_agg(jsonb_build_object('role', h.role, 'body', h.body) order by h.created_at), '[]')
      from (
        select role, body, created_at from public.planner_messages
        where ride_id = p_ride_id and kind <> 'off_topic'
        order by created_at desc limit 6
      ) h
    )
  );
end;
$$;

create or replace function private.log_ai_usage(p_user_id uuid, p_ride_id uuid, p_usage jsonb)
returns void language sql set search_path = '' as $$
  insert into public.ai_usage (user_id, ride_id, model, tokens_in, tokens_out, usd, ok)
  select p_user_id, p_ride_id, u.model, u.tokens_in, u.tokens_out, u.usd, u.ok
  from jsonb_to_recordset(p_usage) as u (model text, tokens_in integer, tokens_out integer, usd numeric, ok boolean);
$$;

-- Saves the rider's message, the answer and the new plan together.
create or replace function public.finish_ai_turn(
  p_user_id     uuid,
  p_ride_id     uuid,
  p_message_id  uuid,
  p_body        text,
  p_started     timestamptz,
  p_kind        text,
  p_reply       text,
  p_plan        jsonb,
  p_usage       jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_plan_id uuid;
begin
  if p_plan is not null then
    insert into public.itineraries (ride_id, created_by, content, model)
    values (p_ride_id, p_user_id, p_plan, p_usage -> -1 ->> 'model')
    returning id into v_plan_id;
  end if;
  insert into public.planner_messages (id, ride_id, role, kind, body, created_at)
  values (p_message_id, p_ride_id, 'user', p_kind, p_body, p_started);
  insert into public.planner_messages (ride_id, role, kind, body, answers, itinerary_id, created_at)
  values (p_ride_id, 'assistant', p_kind, p_reply, p_message_id, v_plan_id, greatest(now(), p_started + interval '1 millisecond'));
  perform private.log_ai_usage(p_user_id, p_ride_id, p_usage);
  update public.rider_private set ai_busy_until = null where user_id = p_user_id;
  return private.ai_turn_result(p_user_id, p_message_id);
end;
$$;

-- Gives the credit back and returns true. After 5 failures in a day it doesn't any more, so that nobody can use the
-- AI for free by making it fail. What the failed tries cost still counts for the daily limit.
create or replace function public.fail_ai_turn(p_user_id uuid, p_ride_id uuid, p_usage jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_refund boolean;
begin
  update public.rider_private set
    ai_failures = case when ai_failed_on = current_date then ai_failures + 1 else 1 end,
    ai_failed_on = current_date,
    ai_busy_until = null
  where user_id = p_user_id
  returning ai_failures <= 5 into v_refund;
  if v_refund then
    update public.rider_private set ai_credits_remaining = least(ai_credits_remaining + 1, private.ai_monthly_credits())
    where user_id = p_user_id;
  end if;
  perform private.log_ai_usage(p_user_id, p_ride_id, p_usage);
  return coalesce(v_refund, false);
end;
$$;

-- Shows one of the plans to the crew, or none. Their phones hear about it because the ride changes.
create or replace function public.share_itinerary(p_ride_id uuid, p_itinerary_id uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_ride_host(p_ride_id) then
    raise exception 'Only the host can share a plan' using errcode = 'P0001';
  end if;
  perform 1 from public.rides where id = p_ride_id for update; -- one at a time
  update public.itineraries set shared_at = null
  where ride_id = p_ride_id and shared_at is not null and id is distinct from p_itinerary_id;
  if p_itinerary_id is not null then
    update public.itineraries set shared_at = coalesce(shared_at, now()) where id = p_itinerary_id and ride_id = p_ride_id;
    if not found then
      raise exception 'This plan isn’t available any more' using errcode = 'P0002';
    end if;
  end if;
  update public.rides set updated_at = now() where id = p_ride_id;
end;
$$;

create or replace function private.keep_evidence()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.evidence := case new.target_type
    when 'ride_message' then (select to_jsonb(m) from public.ride_messages m where m.id = new.target_id)
    when 'expense' then (select to_jsonb(e) from public.expenses e where e.id = new.target_id)
    when 'itinerary' then (select to_jsonb(i) from public.itineraries i where i.id = new.target_id)
    when 'planner_message' then (
      select to_jsonb(m) || jsonb_build_object(
        'asked', (select q.body from public.planner_messages q where q.id = m.answers),
        'plan', (select i.content from public.itineraries i where i.id = m.itinerary_id)
      )
      from public.planner_messages m where m.id = new.target_id
    )
    when 'ride' then (
      select jsonb_build_object('host_id', r.host_id, 'title', r.title, 'description', r.description)
      from public.rides r where r.id = new.target_id
    )
    when 'user' then (
      select jsonb_build_object('nickname', p.nickname, 'full_name', p.full_name, 'avatar_url', p.avatar_url)
      from public.profiles p where p.id = new.target_id
    )
  end;
  return new;
end;
$$;

-- Deletes the messages of closed chats every night, also those with the planner and the plans that were never
-- shared. Reports keep their own copy.
create or replace function private.delete_old_chats()
returns void language sql security definer set search_path = '' as $$
  delete from public.ride_messages m using public.rides r
  where r.id = m.ride_id and now() >= private.chat_closes_at(r.starts_at, r.ends_at, r.ended_at);
  delete from public.planner_messages m using public.rides r
  where r.id = m.ride_id and now() >= private.chat_closes_at(r.starts_at, r.ends_at, r.ended_at);
  delete from public.itineraries i using public.rides r
  where r.id = i.ride_id and i.shared_at is null and now() >= private.chat_closes_at(r.starts_at, r.ends_at, r.ended_at);
$$;

-- ---------- Who may do what ----------

revoke all on public.planner_messages, public.ai_usage, public.place_cache from anon, authenticated;
grant all on public.planner_messages, public.ai_usage, public.place_cache to service_role;
grant select on public.planner_messages to authenticated;
revoke delete on public.itineraries from authenticated;
alter table public.planner_messages enable row level security;
alter table public.ai_usage enable row level security;
alter table public.place_cache enable row level security;

drop policy if exists "host reads planner chat" on public.planner_messages;
create policy "host reads planner chat" on public.planner_messages for select to authenticated
  using (private.is_ride_host(ride_id));
drop policy if exists "read own or ride itineraries" on public.itineraries;
drop policy if exists "delete own itinerary" on public.itineraries;
drop policy if exists "read own or shared itineraries" on public.itineraries;
create policy "read own or shared itineraries" on public.itineraries for select to authenticated
  using (created_by = (select auth.uid()) or (shared_at is not null and private.is_ride_member(ride_id)));

revoke execute on function
  public.my_ai_credits(),
  public.share_itinerary(uuid, uuid),
  public.start_ai_turn(uuid, uuid, uuid, numeric),
  public.finish_ai_turn(uuid, uuid, uuid, text, timestamptz, text, text, jsonb, jsonb),
  public.fail_ai_turn(uuid, uuid, jsonb),
  private.ai_monthly_credits(),
  private.india_month(),
  private.ai_turn_result(uuid, uuid),
  private.log_ai_usage(uuid, uuid, jsonb)
from public, anon, authenticated;
grant execute on function public.my_ai_credits(), public.share_itinerary(uuid, uuid) to authenticated;
-- Only the backend, with the secret key, can spend credits.
grant execute on function
  public.my_ai_credits(),
  public.share_itinerary(uuid, uuid),
  public.start_ai_turn(uuid, uuid, uuid, numeric),
  public.finish_ai_turn(uuid, uuid, uuid, text, timestamptz, text, text, jsonb, jsonb),
  public.fail_ai_turn(uuid, uuid, jsonb)
to service_role;

commit;
notify pgrst, 'reload schema';
