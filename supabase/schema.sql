-- =============================================================================
-- RevCrew - complete database schema (all modules)
--
-- Run ONCE on a fresh Supabase project: SQL Editor -> New query -> paste -> Run.
-- It is a single transaction: if anything fails, nothing is applied.
--
-- Security model
--   * Every table has RLS on. `anon` (signed out) can read nothing.
--   * GRANTs decide which operations/columns a signed-in rider may touch at all;
--     RLS policies decide which rows.
--   * Things a client must never do directly (spend AI credits, look up riders'
--     push tokens) are functions only the backend's secret key can call.
-- =============================================================================

begin;

create extension if not exists postgis with schema extensions;
create extension if not exists pg_net with schema extensions; -- lets the database call an Edge Function
create extension if not exists pg_cron; -- runs jobs on a schedule

-- Helpers used by RLS policies. This schema is not exposed through the REST API.
create schema if not exists private;
grant usage on schema private to authenticated, service_role;

-- =============================================================================
-- 1. Types
-- =============================================================================

create type public.rider_type as enum ('tourer', 'off_roader', 'city_commuter', 'sport_track');
create type public.gender as enum ('male', 'female', 'non_binary', 'prefer_not_to_say');
create type public.ride_type as enum ('touring', 'off_road', 'city', 'sport_track');
create type public.ride_status as enum ('open', 'active', 'completed', 'cancelled');
create type public.ride_role as enum ('host', 'member');
create type public.expense_category as enum ('fuel', 'food', 'tolls', 'stay', 'other');
create type public.listing_category as enum ('helmet', 'riding_gear', 'luggage', 'parts', 'accessories', 'other');
create type public.listing_condition as enum ('new', 'like_new', 'good', 'fair');
create type public.listing_status as enum ('active', 'sold', 'removed');
create type public.report_target as enum ('listing', 'user', 'ride', 'ride_message', 'listing_message', 'expense', 'itinerary', 'planner_message');
create type public.report_reason as enum ('spam', 'scam', 'prohibited_item', 'harassment', 'inappropriate', 'other', 'unsafe');
create type public.report_status as enum ('open', 'reviewed', 'actioned', 'dismissed');

-- =============================================================================
-- 2. Tables
-- Coordinates are plain lat/lng columns (easy for the app to read and write);
-- the PostGIS point used for radius queries is generated from them.
-- =============================================================================

-- ---------- Module 1: profiles ----------

-- Visible to other signed-in riders. Keep anything sensitive in rider_private.
create table public.profiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  full_name      text check (char_length(full_name) between 1 and 80),
  nickname       text check (char_length(nickname) between 1 and 30),
  bike_model     text check (char_length(bike_model) between 1 and 80),
  experience_km  integer check (experience_km between 0 and 5000000),
  age            smallint check (age between 18 and 100),
  gender         public.gender,
  rider_type     public.rider_type,
  avatar_url     text,
  -- Shows the founder badge. Not in the update grant, so it can only be set from the dashboard.
  is_founder     boolean not null default false,
  -- Lets the app decide between "profile setup" and "home" after login.
  is_complete    boolean generated always as (
                   full_name is not null and nickname is not null and bike_model is not null
                   and experience_km is not null and age is not null
                   and gender is not null and rider_type is not null
                 ) stored,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- Visible only to the rider themselves (and the backend).
create table public.rider_private (
  user_id               uuid primary key references public.profiles (id) on delete cascade,
  ai_credits_remaining  integer not null default 20 check (ai_credits_remaining >= 0),
  ai_credits_month      date, -- the month they are for
  ai_busy_until         timestamptz, -- one message at a time
  ai_failures           integer not null default 0, -- on ai_failed_on
  ai_failed_on          date,
  alerts_enabled        boolean not null default true,
  alert_radius_km       integer not null default 50 check (alert_radius_km between 1 and 200),
  -- Where the rider usually rides from. They pick it themselves: it is where the bike is, not the phone.
  area_name             text check (char_length(area_name) between 1 and 200),
  lat                   double precision check (lat between -90 and 90),
  lng                   double precision check (lng between -180 and 180),
  location              extensions.geography(point, 4326) generated always as (
                          extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography
                        ) stored,
  check ((lat is null) = (lng is null))
);

-- ---------- Module 2: rides, members, chat, push ----------

create table public.push_tokens (
  token       text primary key check (token ~ '^Expo(nent)?PushToken\[.+\]$'),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  updated_at  timestamptz not null default now()
);

create table public.rides (
  id                uuid primary key default gen_random_uuid(),
  host_id           uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title             text not null check (char_length(title) between 3 and 100),
  description       text check (char_length(description) <= 1000),
  ride_type         public.ride_type not null,
  start_name        text not null check (char_length(start_name) between 1 and 200),
  start_lat         double precision not null check (start_lat between -90 and 90),
  start_lng         double precision not null check (start_lng between -180 and 180),
  destination_name  text not null check (char_length(destination_name) between 1 and 200),
  destination_lat   double precision not null check (destination_lat between -90 and 90),
  destination_lng   double precision not null check (destination_lng between -180 and 180),
  starts_at         timestamptz not null,
  ends_at           timestamptz check (ends_at > starts_at), -- planned; ended_at is when it really ended
  distance_km       numeric(7, 1) check (distance_km between 0 and 20000), -- by road, the whole route
  riding_min        integer check (riding_min between 0 and 100000), -- minutes on the bike, without breaks
  -- [{name, lat, lng, back}] in riding order. back = after the destination, on the way home.
  stops             jsonb not null default '[]'
                      check (jsonb_typeof(stops) = 'array' and char_length(stops::text) <= 5000),
  round_trip        boolean not null default false, -- ends back at the start
  route             text check (char_length(route) <= 20000), -- encoded polyline, 5 decimals
  -- The file in the ride-photos bucket: <host id>/<file>.jpg. Null = the app's own look.
  -- Not a link, so a ride can never load a picture from somewhere else.
  photo_path        text check (photo_path ~ '^[0-9a-f-]{36}/[0-9]+\.jpg$' and split_part(photo_path, '/', 1) = host_id::text),
  max_riders        smallint not null default 10 check (max_riders between 2 and 100),
  status            public.ride_status not null default 'open',
  started_at        timestamptz,
  ended_at          timestamptz,
  alerted_at        timestamptz, -- set by claim_ride_alert so a ride is only ever pushed once
  start_location    extensions.geography(point, 4326) generated always as (
                      extensions.st_setsrid(extensions.st_makepoint(start_lng, start_lat), 4326)::extensions.geography
                    ) stored,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table public.ride_members (
  ride_id    uuid not null references public.rides (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  role       public.ride_role not null default 'member',
  joined_at  timestamptz not null default now(),
  primary key (ride_id, user_id)
);

create table public.ride_messages (
  id          uuid primary key default gen_random_uuid(),
  ride_id     uuid not null references public.rides (id) on delete cascade,
  sender_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body        text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at  timestamptz not null default now()
);

-- ---------- Module 3: RideSplit ----------

create table public.expenses (
  id           uuid primary key default gen_random_uuid(),
  ride_id      uuid not null references public.rides (id) on delete cascade,
  paid_by      uuid not null references public.profiles (id) on delete cascade,
  created_by   uuid not null references public.profiles (id) on delete cascade,
  category     public.expense_category not null,
  description  text check (char_length(description) <= 200),
  amount       numeric(12, 2) not null check (amount > 0),
  currency     char(3) not null default 'INR',
  created_at   timestamptz not null default now()
);

create table public.expense_splits (
  expense_id  uuid not null references public.expenses (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  share       numeric(12, 2) not null check (share >= 0),
  primary key (expense_id, user_id)
);

-- One row = "from_user has paid to_user this much back".
create table public.settlements (
  id          uuid primary key default gen_random_uuid(),
  ride_id     uuid not null references public.rides (id) on delete cascade,
  from_user   uuid not null references public.profiles (id) on delete cascade,
  to_user     uuid not null references public.profiles (id) on delete cascade,
  amount      numeric(12, 2) not null check (amount > 0),
  created_by  uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  check (from_user <> to_user)
);

-- ---------- Module 4: AI itineraries (written by the backend only) ----------

-- Every plan the AI makes is a new row, so the host can go back to an older one. The crew sees the shared one.
create table public.itineraries (
  id          uuid primary key default gen_random_uuid(),
  ride_id     uuid not null references public.rides (id) on delete cascade,
  created_by  uuid not null references public.profiles (id) on delete cascade,
  content     jsonb not null, -- Plan in backend/app/planner/models.py
  model       text not null,
  shared_at   timestamptz,
  created_at  timestamptz not null default now()
);

-- The host's chat with the planner. Only the host can read it.
create table public.planner_messages (
  id            uuid primary key default gen_random_uuid(),
  ride_id       uuid not null references public.rides (id) on delete cascade,
  role          text not null check (role in ('user', 'assistant')),
  kind          text not null check (kind in ('plan', 'question', 'answer', 'off_topic')),
  body          text not null check (char_length(body) between 1 and 1500),
  answers       uuid unique references public.planner_messages (id) on delete cascade, -- the message this replies to
  itinerary_id  uuid references public.itineraries (id) on delete set null,
  created_at    timestamptz not null default now()
);

-- What every AI call cost. For the daily limit and for looking back. Only the backend can read it.
create table public.ai_usage (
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

-- Answers of the free place searches, so the same place is never asked for twice.
create table public.place_cache (
  key       text primary key check (char_length(key) <= 200),
  places    jsonb not null,
  found_at  timestamptz not null default now()
);

-- ---------- Module 5: live GPS ----------

-- Live positions stream over a private Realtime channel; this table only keeps
-- the latest one per rider for the "last seen" fallback.
create table public.ride_last_locations (
  ride_id      uuid not null references public.rides (id) on delete cascade,
  user_id      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  lat          double precision not null check (lat between -90 and 90),
  lng          double precision not null check (lng between -180 and 180),
  heading      real,
  speed_mps    real,
  recorded_at  timestamptz not null default now(),
  primary key (ride_id, user_id)
);

-- ---------- Module 6: marketplace, reports, blocks ----------

create table public.listings (
  id             uuid primary key default gen_random_uuid(),
  seller_id      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title          text not null check (char_length(title) between 3 and 100),
  description    text check (char_length(description) <= 2000),
  category       public.listing_category not null,
  condition      public.listing_condition not null,
  price          numeric(12, 2) not null check (price >= 0),
  currency       char(3) not null default 'INR',
  photo_paths    text[] not null default '{}' check (cardinality(photo_paths) <= 5),
  location_name  text not null check (char_length(location_name) between 1 and 200),
  status         public.listing_status not null default 'active',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table public.listing_conversations (
  id          uuid primary key default gen_random_uuid(),
  listing_id  uuid not null references public.listings (id) on delete cascade,
  buyer_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  seller_id   uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  unique (listing_id, buyer_id),
  check (buyer_id <> seller_id)
);

create table public.listing_messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null references public.listing_conversations (id) on delete cascade,
  sender_id        uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body             text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at       timestamptz not null default now()
);

-- target_id has no foreign key on purpose: a report must survive the reported
-- content being deleted.
create table public.reports (
  id           uuid primary key default gen_random_uuid(),
  reporter_id  uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  target_type  public.report_target not null,
  target_id    uuid not null,
  reason       public.report_reason not null,
  details      text check (char_length(details) <= 1000),
  evidence     jsonb, -- a copy of what was reported, filled in by private.keep_evidence
  status       public.report_status not null default 'open',
  created_at   timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);

create table public.user_blocks (
  blocker_id  uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  blocked_id  uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

-- =============================================================================
-- 3. Indexes (primary keys and unique constraints are already indexed)
-- =============================================================================

create index rider_private_location_idx on public.rider_private using gist (location);
create index push_tokens_user_idx on public.push_tokens (user_id);
create index rides_start_location_idx on public.rides using gist (start_location);
create index rides_status_starts_idx on public.rides (status, starts_at);
create index rides_host_idx on public.rides (host_id);
create index ride_members_user_idx on public.ride_members (user_id);
create index ride_messages_ride_idx on public.ride_messages (ride_id, created_at desc);
create index expenses_ride_idx on public.expenses (ride_id, created_at desc);
create index expense_splits_user_idx on public.expense_splits (user_id);
create index settlements_ride_idx on public.settlements (ride_id);
create index itineraries_ride_created_idx on public.itineraries (ride_id, created_at desc);
create unique index itineraries_one_shared_idx on public.itineraries (ride_id) where shared_at is not null;
create index itineraries_creator_idx on public.itineraries (created_by);
create index planner_messages_ride_idx on public.planner_messages (ride_id, created_at desc);
create index ai_usage_created_idx on public.ai_usage (created_at);
create index listings_status_idx on public.listings (status, created_at desc);
create index listings_seller_idx on public.listings (seller_id);
create index listing_conversations_buyer_idx on public.listing_conversations (buyer_id);
create index listing_conversations_seller_idx on public.listing_conversations (seller_id);
create index listing_messages_conversation_idx on public.listing_messages (conversation_id, created_at desc);
create index reports_status_idx on public.reports (status, created_at);
create index user_blocks_blocked_idx on public.user_blocks (blocked_id);

-- =============================================================================
-- 4. Policy helpers
-- SECURITY DEFINER so they can read membership/blocks without re-triggering RLS
-- (a policy on ride_members that queried ride_members would recurse forever).
-- =============================================================================

create function private.is_ride_member(p_ride_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.ride_members
    where ride_id = p_ride_id and user_id = (select auth.uid())
  );
$$;

create function private.is_ride_host(p_ride_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.rides
    where id = p_ride_id and host_id = (select auth.uid())
  );
$$;

create function private.user_in_ride(p_ride_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.ride_members
    where ride_id = p_ride_id and user_id = p_user_id
  );
$$;

-- When a ride's chat closes and its messages are deleted.
create function private.chat_closes_at(p_starts_at timestamptz, p_ends_at timestamptz, p_ended_at timestamptz)
returns timestamptz language sql stable set search_path = '' as $$
  -- Rides without a planned end count as 12 hours long, like in the app. A ride can also end later than planned.
  select greatest(coalesce(p_ends_at, p_starts_at + interval '12 hours'), p_ended_at) + interval '7 days';
$$;

-- A chat needs at least two riders.
create function private.can_chat(p_ride_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_ride_member(p_ride_id)
    and (select count(*) from public.ride_members where ride_id = p_ride_id) >= 2
    and exists (
      select 1 from public.rides r
      where r.id = p_ride_id and now() < private.chat_closes_at(r.starts_at, r.ends_at, r.ended_at)
    );
$$;

create function private.is_ride_active(p_ride_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.rides where id = p_ride_id and status = 'active');
$$;

-- What a rider is owed in a ride. Negative = they owe money.
create function private.ride_net(p_ride_id uuid, p_user_id uuid)
returns numeric language sql stable set search_path = '' as $$
  select coalesce((select sum(e.amount) from public.expenses e where e.ride_id = p_ride_id and e.paid_by = p_user_id), 0)
    - coalesce((
        select sum(s.share) from public.expense_splits s join public.expenses e on e.id = s.expense_id
        where e.ride_id = p_ride_id and s.user_id = p_user_id
      ), 0)
    + coalesce((select sum(t.amount) from public.settlements t where t.ride_id = p_ride_id and t.from_user = p_user_id), 0)
    - coalesce((select sum(t.amount) from public.settlements t where t.ride_id = p_ride_id and t.to_user = p_user_id), 0);
$$;

-- True if either rider has blocked the other.
create function private.is_blocked_with(p_other uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_blocks
    where (blocker_id = (select auth.uid()) and blocked_id = p_other)
       or (blocker_id = p_other and blocked_id = (select auth.uid()))
  );
$$;

-- True if the other rider has blocked this one.
create function private.has_blocked_me(p_other uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_blocks
    where blocker_id = p_other and blocked_id = (select auth.uid())
  );
$$;

-- Realtime channels are named ride:<ride id> or ride:<ride id>:<suffix>.
create function private.can_use_ride_topic(p_topic text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if p_topic is null
     or p_topic !~ '^ride:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(:[a-z_]+)?$' then
    return false;
  end if;
  return private.is_ride_member(substr(p_topic, 6, 36)::uuid);
end;
$$;

-- =============================================================================
-- 5. Triggers
-- =============================================================================

create function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();
create trigger rides_touch before update on public.rides
  for each row execute function private.touch_updated_at();
create trigger listings_touch before update on public.listings
  for each row execute function private.touch_updated_at();

-- Every new Google sign-in gets an (incomplete) profile.
create function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, avatar_url)
  values (
    new.id,
    nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')), 80), ''),
    new.raw_user_meta_data ->> 'avatar_url'
  );
  insert into public.rider_private (user_id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- The host is automatically the first member of their ride.
create function private.add_host_as_member()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.ride_members (ride_id, user_id, role) values (new.id, new.host_id, 'host');
  return new;
end;
$$;

create trigger rides_add_host after insert on public.rides
  for each row execute function private.add_host_as_member();

-- Realtime can't tell one ride's crew that somebody left or was removed, but it does tell them the ride changed.
-- New and deleted expenses and payments reach the crew the same way.
create function private.touch_ride()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.rides set updated_at = now() where id = coalesce(new.ride_id, old.ride_id);
  return null;
end;
$$;

create trigger ride_members_touch_ride after delete on public.ride_members
  for each row execute function private.touch_ride();
create trigger expenses_touch_ride after insert or delete on public.expenses
  for each row execute function private.touch_ride();
create trigger settlements_touch_ride after insert or delete on public.settlements
  for each row execute function private.touch_ride();

-- Asks the ride-alert Edge Function to tell riders nearby. Runs in the background after the ride is saved, and a
-- problem here never stops a ride from being posted. Does nothing until the project_url secret exists (see README.md).
create function private.request_ride_alert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  if v_url is not null then
    perform net.http_post(
      url := v_url || '/functions/v1/ride-alert',
      body := jsonb_build_object('ride_id', new.id),
      timeout_milliseconds := 30000
    );
  end if;
  return null;
exception when others then
  raise warning 'Could not request the ride alert: %', sqlerrm;
  return null;
end;
$$;

create trigger rides_request_alert after insert on public.rides
  for each row execute function private.request_ride_alert();

-- Keep ride status transitions sane and stamp start/end times.
create function private.guard_ride_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> old.status then
    if not (
      (old.status = 'open' and new.status in ('active', 'cancelled'))
      or (old.status = 'active' and new.status = 'completed')
    ) then
      raise exception 'Ride cannot go from % to %', old.status, new.status using errcode = 'P0001';
    end if;
    if new.status = 'active' then
      new.started_at := now();
    else
      new.ended_at := now();
    end if;
  end if;

  if new.max_riders < old.max_riders
     and new.max_riders < (select count(*) from public.ride_members where ride_id = new.id) then
    raise exception 'More riders than that have already joined' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger rides_guard before update on public.rides
  for each row execute function private.guard_ride_update();

-- "Start at 05:30" or "by 6 am".
create function private.tells_time(p_text text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_text ~* '\d{1,2}[:.]\d{2}|\d\s*[ap]\.?m\y', false);
$$;

-- A shared plan as riders see it who haven't joined: the days, roads and halts, but not when the crew is where.
-- Only while the ride is open to them. Null if they may not see it.
create function private.plan_preview(p_itinerary_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', i.id, 'ride_id', i.ride_id, 'shared_at', i.shared_at, 'created_at', i.created_at,
    'content', i.content || jsonb_build_object(
      'tips', (
        select coalesce(jsonb_agg(tip order by n), '[]')
        from jsonb_array_elements(i.content -> 'tips') with ordinality t (tip, n)
        where not private.tells_time(tip #>> '{}')
      ),
      'days', (
        select coalesce(jsonb_agg(day || jsonb_build_object(
          'start_time', null,
          'warnings', (
            select coalesce(jsonb_agg(warning order by m), '[]')
            from jsonb_array_elements(day -> 'warnings') with ordinality w (warning, m)
            where not private.tells_time(warning #>> '{}')
          ),
          'halts', (
            select coalesce(jsonb_agg(halt || jsonb_build_object(
              'arrive', null, 'ride_minutes', null, 'minutes', 0,
              'note', case when private.tells_time(halt ->> 'note') then '' else halt ->> 'note' end
            ) order by m), '[]')
            from jsonb_array_elements(day -> 'halts') with ordinality h (halt, m)
          )
        ) order by n), '[]')
        from jsonb_array_elements(i.content -> 'days') with ordinality d (day, n)
      )
    )
  )
  from public.itineraries i join public.rides r on r.id = i.ride_id
  where i.id = p_itinerary_id and i.shared_at is not null
    and r.status = 'open' and not private.is_blocked_with(r.host_id);
$$;

-- The plan the host shared: all of it for the crew, a preview for others. Null if there is none.
create function public.shared_plan(p_ride_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case
    when private.is_ride_member(p_ride_id) or private.is_ride_host(p_ride_id) then jsonb_build_object(
      'id', i.id, 'ride_id', i.ride_id, 'shared_at', i.shared_at, 'created_at', i.created_at, 'content', i.content
    )
    else private.plan_preview(i.id)
  end
  from public.itineraries i where i.ride_id = p_ride_id and i.shared_at is not null;
$$;

-- Reports keep a copy of what was reported, because its owner can change or delete it.
-- Not SECURITY DEFINER on purpose: riders can read their own reports, so it may only copy what they can see.
create function private.keep_evidence()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.evidence := case new.target_type
    when 'ride_message' then (select to_jsonb(m) from public.ride_messages m where m.id = new.target_id)
    when 'expense' then (select to_jsonb(e) from public.expenses e where e.id = new.target_id)
    when 'itinerary' then coalesce(
      (select to_jsonb(i) from public.itineraries i where i.id = new.target_id), private.plan_preview(new.target_id)
    )
    when 'planner_message' then (
      select to_jsonb(m) || jsonb_build_object(
        'asked', (select q.body from public.planner_messages q where q.id = m.answers),
        'plan', (select i.content from public.itineraries i where i.id = m.itinerary_id)
      )
      from public.planner_messages m where m.id = new.target_id
    )
    when 'ride' then (
      select jsonb_build_object('host_id', r.host_id, 'title', r.title, 'description', r.description, 'photo_path', r.photo_path)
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

create trigger reports_keep_evidence before insert on public.reports
  for each row execute function private.keep_evidence();

-- =============================================================================
-- 6. Functions the app calls (supabase.rpc)
-- =============================================================================

-- Joining goes through here so two people cannot race for the last spot.
create function public.join_ride(p_ride_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_ride public.rides;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  select * into v_ride from public.rides where id = p_ride_id for update;

  if not found or private.is_blocked_with(v_ride.host_id) then
    raise exception 'Ride not found' using errcode = 'P0002';
  end if;
  if private.is_ride_member(p_ride_id) then
    return;
  end if;
  if v_ride.status not in ('open', 'active') then
    raise exception 'This ride is closed' using errcode = 'P0001';
  end if;
  if (select count(*) from public.ride_members where ride_id = p_ride_id) >= v_ride.max_riders then
    raise exception 'This ride is full' using errcode = 'P0001';
  end if;

  insert into public.ride_members (ride_id, user_id) values (p_ride_id, auth.uid());
end;
$$;

-- A phone's push token follows whoever is signed in on it, hence the upsert
-- across users (which RLS would otherwise forbid).
create function public.register_push_token(p_token text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  insert into public.push_tokens (token, user_id) values (p_token, auth.uid())
  on conflict (token) do update set user_id = excluded.user_id, updated_at = now();
end;
$$;

-- Upcoming open rides starting near a point. SECURITY INVOKER: RLS still applies.
create function public.nearby_rides(
  p_lat double precision, p_lng double precision, p_radius_km double precision default 50
)
returns table (ride_id uuid, distance_km double precision)
language sql stable set search_path = '' as $$
  with here as (
    select extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography as point
  )
  select r.id, extensions.st_distance(r.start_location, here.point) / 1000
  from public.rides r, here
  where r.status = 'open'
    and r.starts_at > now()
    and extensions.st_dwithin(r.start_location, here.point, least(p_radius_km, 500) * 1000)
  order by 2
  limit 100;
$$;

-- Saves an expense and its splits together. The app works out the shares, also for an equal split, so that
-- riders get exactly what they saw. It picks the id too: sending again after a lost answer can't add it twice.
create function public.add_expense(
  p_id           uuid,
  p_ride_id      uuid,
  p_paid_by      uuid,
  p_category     public.expense_category,
  p_amount       numeric,
  p_riders       uuid[],
  p_shares       numeric[],
  p_description  text default null
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_ride_member(p_ride_id) then
    raise exception 'You are not in this ride' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.expenses where id = p_id and created_by = auth.uid()) then
    return;
  end if;
  if not private.user_in_ride(p_ride_id, p_paid_by)
     or exists (select 1 from unnest(p_riders) u where not private.user_in_ride(p_ride_id, u)) then
    raise exception 'Someone in this split has left the ride' using errcode = 'P0001';
  end if;
  if cardinality(p_shares) is distinct from cardinality(p_riders)
     or (select sum(round(s, 2)) from unnest(p_shares) s) is distinct from round(p_amount, 2) then
    raise exception 'The shares have to add up to the total' using errcode = 'P0001';
  end if;

  insert into public.expenses (id, ride_id, paid_by, created_by, category, description, amount)
  values (p_id, p_ride_id, p_paid_by, auth.uid(), p_category, nullif(btrim(p_description), ''), round(p_amount, 2));
  insert into public.expense_splits (expense_id, user_id, share)
  select p_id, s.rider, round(s.share, 2) from unnest(p_riders, p_shares) as s (rider, share);
end;
$$;

-- Records that one rider paid another back. Only for one of the two, and never more than is owed, so that both
-- of them marking the same payment can't count it twice.
create function public.settle_up(p_id uuid, p_ride_id uuid, p_from uuid, p_to uuid, p_amount numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_ride_member(p_ride_id) or auth.uid() not in (p_from, p_to) then
    raise exception 'Only the two riders involved can mark this as paid' using errcode = 'P0001';
  end if;
  perform 1 from public.rides where id = p_ride_id for update; -- one at a time
  if exists (select 1 from public.settlements where id = p_id and created_by = auth.uid()) then
    return;
  end if;
  if private.ride_net(p_ride_id, p_from) > -p_amount or private.ride_net(p_ride_id, p_to) < p_amount then
    raise exception 'The balances just changed. Take another look' using errcode = 'P0001';
  end if;
  insert into public.settlements (id, ride_id, from_user, to_user, amount) values (p_id, p_ride_id, p_from, p_to, p_amount);
end;
$$;

-- What the rider is owed (or owes, if negative) in each of their rides.
create function public.my_balances()
returns table (ride_id uuid, net numeric)
language sql stable security definer set search_path = '' as $$
  select m.ride_id, private.ride_net(m.ride_id, m.user_id)
  from public.ride_members m where m.user_id = (select auth.uid());
$$;

create function private.ai_monthly_credits()
returns integer language sql immutable set search_path = '' as $$ select 20 $$;

create function private.india_month()
returns date language sql stable set search_path = '' as $$
  select date_trunc('month', now() at time zone 'Asia/Kolkata')::date;
$$;

-- The rider's credits this month. They fill up again by themselves on the 1st.
create function public.my_ai_credits()
returns table (remaining integer, monthly integer, resets_on date)
language sql stable security definer set search_path = '' as $$
  select
    case when rp.ai_credits_month = private.india_month() then rp.ai_credits_remaining else private.ai_monthly_credits() end,
    private.ai_monthly_credits(),
    (private.india_month() + interval '1 month')::date
  from public.rider_private rp where rp.user_id = (select auth.uid());
$$;

-- Shows one of the plans to the crew, or none. Their phones hear about it because the ride changes.
create function public.share_itinerary(p_ride_id uuid, p_itinerary_id uuid default null)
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

-- =============================================================================
-- 7. Functions only the backend may call (secret key / service_role)
-- =============================================================================

-- Marks the ride as alerted and returns {title, starts_at, phones: [{token, km}]} for "Wanna join a ride?".
-- Null the second time, for rides that can't be joined, or when the host already sent 5 alerts in a day.
-- One value instead of rows, because the API cuts off lists after 1000 rows.
create function public.claim_ride_alert(p_ride_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_ride public.rides;
  v_phones jsonb;
begin
  update public.rides r set alerted_at = now()
  where r.id = p_ride_id
    and r.alerted_at is null
    and r.status = 'open'
    and r.starts_at > now()
    and (
      select count(*) from public.rides o
      where o.host_id = r.host_id and o.alerted_at > now() - interval '1 day'
    ) < 5
  returning r.* into v_ride;
  if not found then
    return null;
  end if;

  select jsonb_agg(jsonb_build_object('token', pt.token, 'km', extensions.st_distance(rp.location, v_ride.start_location) / 1000))
  into v_phones
  from public.rider_private rp
  join public.push_tokens pt on pt.user_id = rp.user_id
  where rp.alerts_enabled
    and extensions.st_dwithin(rp.location, v_ride.start_location, 200000) -- the largest radius allowed; uses the index
    and extensions.st_dwithin(rp.location, v_ride.start_location, rp.alert_radius_km * 1000.0)
    and rp.user_id <> v_ride.host_id
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = rp.user_id and b.blocked_id = v_ride.host_id)
         or (b.blocker_id = v_ride.host_id and b.blocked_id = rp.user_id)
    );
  return jsonb_build_object('title', v_ride.title, 'starts_at', v_ride.starts_at, 'phones', coalesce(v_phones, '[]'));
end;
$$;

-- What the app needs to show an answer.
create function private.ai_turn_result(p_user_id uuid, p_message_id uuid)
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

-- Before asking the AI: may this rider ask, and is there budget? Takes a credit and hands over what the AI needs.
create function public.start_ai_turn(p_user_id uuid, p_ride_id uuid, p_message_id uuid, p_daily_usd numeric)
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

create function private.log_ai_usage(p_user_id uuid, p_ride_id uuid, p_usage jsonb)
returns void language sql set search_path = '' as $$
  insert into public.ai_usage (user_id, ride_id, model, tokens_in, tokens_out, usd, ok)
  select p_user_id, p_ride_id, u.model, u.tokens_in, u.tokens_out, u.usd, u.ok
  from jsonb_to_recordset(p_usage) as u (model text, tokens_in integer, tokens_out integer, usd numeric, ok boolean);
$$;

-- Saves the rider's message, the answer and the new plan together.
create function public.finish_ai_turn(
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
create function public.fail_ai_turn(p_user_id uuid, p_ride_id uuid, p_usage jsonb)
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

-- Deletes the messages of closed chats every night, also those with the planner and the plans that were never
-- shared. Reports keep their own copy.
create function private.delete_old_chats()
returns void language sql security definer set search_path = '' as $$
  delete from public.ride_messages m using public.rides r
  where r.id = m.ride_id and now() >= private.chat_closes_at(r.starts_at, r.ends_at, r.ended_at);
  delete from public.planner_messages m using public.rides r
  where r.id = m.ride_id and now() >= private.chat_closes_at(r.starts_at, r.ends_at, r.ended_at);
  delete from public.itineraries i using public.rides r
  where r.id = i.ride_id and i.shared_at is null and now() >= private.chat_closes_at(r.starts_at, r.ends_at, r.ended_at);
$$;

select cron.schedule('delete-old-chats', '30 20 * * *', 'select private.delete_old_chats()'); -- 2:00 am in India

-- =============================================================================
-- 8. Grants: start from nothing, then allow exactly what the app needs
-- =============================================================================

revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public;

grant usage on schema public to authenticated, service_role;
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;
grant execute on all functions in schema private to authenticated, service_role;
revoke execute on function
  private.delete_old_chats(),
  private.ai_turn_result(uuid, uuid),
  private.log_ai_usage(uuid, uuid, jsonb),
  private.ai_monthly_credits(),
  private.india_month()
from authenticated;

grant select on public.profiles to authenticated;
grant update (full_name, nickname, bike_model, experience_km, age, gender, rider_type, avatar_url)
  on public.profiles to authenticated;

grant select on public.rider_private to authenticated;
-- ai_credits_remaining is deliberately missing from this list.
grant update (alerts_enabled, alert_radius_km, area_name, lat, lng)
  on public.rider_private to authenticated;

grant select, delete on public.push_tokens to authenticated;

grant select on public.rides to authenticated;
grant insert (title, description, ride_type, start_name, start_lat, start_lng,
              destination_name, destination_lat, destination_lng, starts_at, max_riders,
              ends_at, distance_km, route, stops, round_trip, riding_min, photo_path)
  on public.rides to authenticated;
grant update (title, description, ride_type, start_name, start_lat, start_lng,
              destination_name, destination_lat, destination_lng, starts_at, max_riders, status,
              ends_at, distance_km, route, stops, round_trip, riding_min, photo_path)
  on public.rides to authenticated;

grant select, delete on public.ride_members to authenticated;
grant select, delete on public.ride_messages to authenticated;
-- The app picks the id, so sending again after a lost answer can't post a message twice.
grant insert (id, ride_id, body) on public.ride_messages to authenticated;

grant select, delete on public.expenses to authenticated;
grant select on public.expense_splits to authenticated;
grant select, delete on public.settlements to authenticated;

grant select on public.itineraries to authenticated;
grant select on public.planner_messages to authenticated;

grant select, insert, update, delete on public.ride_last_locations to authenticated;

grant select, delete on public.listings to authenticated;
grant insert (title, description, category, condition, price, photo_paths, location_name)
  on public.listings to authenticated;
grant update (title, description, category, condition, price, photo_paths, location_name, status)
  on public.listings to authenticated;

grant select on public.listing_conversations to authenticated;
grant insert (listing_id, seller_id) on public.listing_conversations to authenticated;
grant select on public.listing_messages to authenticated;
grant insert (conversation_id, body) on public.listing_messages to authenticated;

grant select on public.reports to authenticated;
grant insert (target_type, target_id, reason, details) on public.reports to authenticated;

grant select, delete on public.user_blocks to authenticated;
grant insert (blocked_id) on public.user_blocks to authenticated;

grant execute on function
  public.join_ride(uuid),
  public.register_push_token(text),
  public.nearby_rides(double precision, double precision, double precision),
  public.add_expense(uuid, uuid, uuid, public.expense_category, numeric, uuid[], numeric[], text),
  public.settle_up(uuid, uuid, uuid, uuid, numeric),
  public.my_balances(),
  public.my_ai_credits(),
  public.share_itinerary(uuid, uuid),
  public.shared_plan(uuid)
to authenticated;

-- =============================================================================
-- 9. Row Level Security
-- =============================================================================

alter table public.profiles              enable row level security;
alter table public.rider_private         enable row level security;
alter table public.push_tokens           enable row level security;
alter table public.rides                 enable row level security;
alter table public.ride_members          enable row level security;
alter table public.ride_messages         enable row level security;
alter table public.expenses              enable row level security;
alter table public.expense_splits        enable row level security;
alter table public.settlements           enable row level security;
alter table public.itineraries           enable row level security;
alter table public.planner_messages      enable row level security;
alter table public.ai_usage              enable row level security;
alter table public.place_cache           enable row level security;
alter table public.ride_last_locations   enable row level security;
alter table public.listings              enable row level security;
alter table public.listing_conversations enable row level security;
alter table public.listing_messages      enable row level security;
alter table public.reports               enable row level security;
alter table public.user_blocks           enable row level security;

-- profiles: you can still see the name of someone you blocked, to be able to unblock them
create policy "read profiles" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or not private.has_blocked_me(id));
create policy "edit own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- rider_private
create policy "read own private data" on public.rider_private for select to authenticated
  using (user_id = (select auth.uid()));
create policy "edit own private data" on public.rider_private for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- push_tokens (inserted through register_push_token)
create policy "read own tokens" on public.push_tokens for select to authenticated
  using (user_id = (select auth.uid()));
create policy "delete own tokens" on public.push_tokens for delete to authenticated
  using (user_id = (select auth.uid()));

-- rides: anyone signed in can browse open rides; other states are members-only
create policy "read rides" on public.rides for select to authenticated
  using (
    host_id = (select auth.uid())
    or private.is_ride_member(id)
    or (status = 'open' and not private.is_blocked_with(host_id))
  );
create policy "host creates ride" on public.rides for insert to authenticated
  with check (host_id = (select auth.uid()) and status = 'open');
create policy "host edits ride" on public.rides for update to authenticated
  using (host_id = (select auth.uid())) with check (host_id = (select auth.uid()));

-- ride_members (inserted through join_ride)
create policy "read ride members" on public.ride_members for select to authenticated
  using (
    private.is_ride_member(ride_id)
    or exists (select 1 from public.rides r where r.id = ride_id) -- i.e. a ride you can see
  );
create policy "leave ride or host removes member" on public.ride_members for delete to authenticated
  using (
    role = 'member'
    and (user_id = (select auth.uid()) or private.is_ride_host(ride_id))
  );

-- ride_messages
create policy "members read chat" on public.ride_messages for select to authenticated
  using (private.is_ride_member(ride_id) and not private.is_blocked_with(sender_id));
create policy "members send chat" on public.ride_messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and private.can_chat(ride_id));
create policy "delete own chat message" on public.ride_messages for delete to authenticated
  using (sender_id = (select auth.uid()));

-- expenses (inserted through add_expense)
create policy "members read expenses" on public.expenses for select to authenticated
  using (private.is_ride_member(ride_id));
create policy "creator or host deletes expense" on public.expenses for delete to authenticated
  using (
    private.is_ride_member(ride_id)
    and (created_by = (select auth.uid()) or private.is_ride_host(ride_id))
  );
create policy "members read splits" on public.expense_splits for select to authenticated
  using (exists (
    select 1 from public.expenses e where e.id = expense_id and private.is_ride_member(e.ride_id)
  ));

-- settlements (inserted through settle_up): both riders can undo one, so nobody is stuck with a payment that never came
create policy "members read settlements" on public.settlements for select to authenticated
  using (private.is_ride_member(ride_id));
create policy "payer or payee deletes settlement" on public.settlements for delete to authenticated
  using ((select auth.uid()) in (from_user, to_user) and private.is_ride_member(ride_id));

-- itineraries (inserted by the backend, shared through share_itinerary)
create policy "read own or shared itineraries" on public.itineraries for select to authenticated
  using (created_by = (select auth.uid()) or (shared_at is not null and private.is_ride_member(ride_id)));

-- planner_messages (inserted by the backend). ai_usage and place_cache have no policy: only for the backend.
create policy "host reads planner chat" on public.planner_messages for select to authenticated
  using (private.is_ride_host(ride_id));

-- ride_last_locations: share only while the ride is running
create policy "members read last locations" on public.ride_last_locations for select to authenticated
  using (private.is_ride_member(ride_id));
create policy "share own location" on public.ride_last_locations for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and private.is_ride_member(ride_id) and private.is_ride_active(ride_id)
  );
create policy "update own location" on public.ride_last_locations for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and private.is_ride_member(ride_id) and private.is_ride_active(ride_id)
  );
create policy "remove own location" on public.ride_last_locations for delete to authenticated
  using (user_id = (select auth.uid()));

-- listings
create policy "read listings" on public.listings for select to authenticated
  using (
    seller_id = (select auth.uid())
    or (status in ('active', 'sold') and not private.is_blocked_with(seller_id))
  );
create policy "create own listing" on public.listings for insert to authenticated
  with check (seller_id = (select auth.uid()));
-- A listing the backend/moderator marked 'removed' cannot be revived by the seller.
create policy "edit own listing" on public.listings for update to authenticated
  using (seller_id = (select auth.uid()) and status <> 'removed')
  with check (seller_id = (select auth.uid()));
create policy "delete own listing" on public.listings for delete to authenticated
  using (seller_id = (select auth.uid()));

-- listing chat
create policy "read own conversations" on public.listing_conversations for select to authenticated
  using ((select auth.uid()) in (buyer_id, seller_id));
create policy "buyer starts conversation" on public.listing_conversations for insert to authenticated
  with check (
    buyer_id = (select auth.uid())
    and not private.is_blocked_with(seller_id)
    and exists (
      select 1 from public.listings l
      where l.id = listing_conversations.listing_id
        and l.seller_id = listing_conversations.seller_id
        and l.status = 'active'
    )
  );
create policy "read own listing messages" on public.listing_messages for select to authenticated
  using (exists (
    select 1 from public.listing_conversations c
    where c.id = conversation_id and (select auth.uid()) in (c.buyer_id, c.seller_id)
  ));
create policy "send listing message" on public.listing_messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.listing_conversations c
      where c.id = conversation_id
        and (select auth.uid()) in (c.buyer_id, c.seller_id)
        and not private.is_blocked_with(
          case when c.buyer_id = (select auth.uid()) then c.seller_id else c.buyer_id end
        )
    )
  );

-- reports (reviewed in the Supabase dashboard)
create policy "read own reports" on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()));
create policy "create report" on public.reports for insert to authenticated
  with check (reporter_id = (select auth.uid()));

-- user_blocks
create policy "read own blocks" on public.user_blocks for select to authenticated
  using (blocker_id = (select auth.uid()));
create policy "block a user" on public.user_blocks for insert to authenticated
  with check (blocker_id = (select auth.uid()));
create policy "unblock a user" on public.user_blocks for delete to authenticated
  using (blocker_id = (select auth.uid()));

-- =============================================================================
-- 10. Realtime
-- =============================================================================

-- Row changes pushed to the app (RLS above still filters who receives what).
alter publication supabase_realtime add table
  public.ride_messages, public.ride_members, public.rides, public.listing_messages;

-- Live GPS: private broadcast/presence channels, ride members only.
create policy "ride members receive on ride channels" on realtime.messages for select to authenticated
  using (extension in ('broadcast', 'presence') and private.can_use_ride_topic((select realtime.topic())));
create policy "ride members send on ride channels" on realtime.messages for insert to authenticated
  with check (extension in ('broadcast', 'presence') and private.can_use_ride_topic((select realtime.topic())));

-- =============================================================================
-- 11. Storage
-- Public buckets (images load by URL). Riders can only write inside a folder
-- named after their own user id, e.g. listing-photos/<user id>/<file>.jpg
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 1048576, array['image/jpeg', 'image/png', 'image/webp']),
  ('ride-photos', 'ride-photos', true, 1048576, array['image/jpeg']),
  ('listing-photos', 'listing-photos', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']);

create policy "read own files" on storage.objects for select to authenticated
  using (bucket_id in ('avatars', 'ride-photos', 'listing-photos')
         and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "upload own files" on storage.objects for insert to authenticated
  with check (bucket_id in ('avatars', 'ride-photos', 'listing-photos')
              and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "replace own files" on storage.objects for update to authenticated
  using (bucket_id in ('avatars', 'ride-photos', 'listing-photos')
         and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id in ('avatars', 'ride-photos', 'listing-photos')
              and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "delete own files" on storage.objects for delete to authenticated
  using (bucket_id in ('avatars', 'ride-photos', 'listing-photos')
         and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;
