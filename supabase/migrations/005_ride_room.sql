-- Ride Room chat, reports and blocks. Only for projects created before these were in schema.sql.
-- Safe to run more than once.
begin;

-- The app picks each message's id, so sending again after a lost answer can't post it twice.
grant insert (id) on public.ride_messages to authenticated;

-- Riders can still see the name of someone they blocked, to be able to unblock them. Not the other way round.
create or replace function private.has_blocked_me(p_other uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_blocks
    where blocker_id = p_other and blocked_id = (select auth.uid())
  );
$$;
revoke execute on function private.has_blocked_me(uuid) from public;
grant execute on function private.has_blocked_me(uuid) to authenticated, service_role;

drop policy if exists "read profiles" on public.profiles;
create policy "read profiles" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or not private.has_blocked_me(id));

-- Reports keep a copy of what was reported, because its owner can change or delete it.
alter table public.reports add column if not exists evidence jsonb;

create or replace function private.keep_evidence()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.evidence := case new.target_type
    when 'ride_message' then (select to_jsonb(m) from public.ride_messages m where m.id = new.target_id)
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
revoke execute on function private.keep_evidence() from public;

drop trigger if exists reports_keep_evidence on public.reports;
create trigger reports_keep_evidence before insert on public.reports
  for each row execute function private.keep_evidence();

-- A chat needs at least two riders, and closes 7 days after the ride ends.
create or replace function private.chat_closes_at(p_starts_at timestamptz, p_ends_at timestamptz, p_ended_at timestamptz)
returns timestamptz language sql stable set search_path = '' as $$
  -- Rides without a planned end count as 12 hours long, like in the app. A ride can also end later than planned.
  select greatest(coalesce(p_ends_at, p_starts_at + interval '12 hours'), p_ended_at) + interval '7 days';
$$;
create or replace function private.can_chat(p_ride_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_ride_member(p_ride_id)
    and (select count(*) from public.ride_members where ride_id = p_ride_id) >= 2
    and exists (
      select 1 from public.rides r
      where r.id = p_ride_id and now() < private.chat_closes_at(r.starts_at, r.ends_at, r.ended_at)
    );
$$;
revoke execute on function private.chat_closes_at(timestamptz, timestamptz, timestamptz), private.can_chat(uuid) from public;
grant execute on function private.chat_closes_at(timestamptz, timestamptz, timestamptz), private.can_chat(uuid) to authenticated, service_role;

drop policy if exists "members send chat" on public.ride_messages;
create policy "members send chat" on public.ride_messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and private.can_chat(ride_id));

-- Deletes the messages of closed chats every night. Reports keep their own copy.
create extension if not exists pg_cron;
create or replace function private.delete_old_chats()
returns void language sql security definer set search_path = '' as $$
  delete from public.ride_messages m using public.rides r
  where r.id = m.ride_id and now() >= private.chat_closes_at(r.starts_at, r.ends_at, r.ended_at);
$$;
revoke execute on function private.delete_old_chats() from public;
select cron.schedule('delete-old-chats', '30 20 * * *', 'select private.delete_old_chats()'); -- 2:00 am in India

-- Realtime can't tell one ride's crew that somebody left or was removed, but it does tell them the ride changed.
create or replace function private.touch_ride()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.rides set updated_at = now() where id = old.ride_id;
  return null;
end;
$$;
revoke execute on function private.touch_ride() from public;
drop trigger if exists ride_members_touch_ride on public.ride_members;
create trigger ride_members_touch_ride after delete on public.ride_members
  for each row execute function private.touch_ride();

commit;
notify pgrst, 'reload schema';
