-- Riders who haven't joined can see a shared plan too, without the times. Only for projects created before this was
-- in schema.sql. Run 007_trip_planner.sql first. Safe to run more than once.
begin;

-- "Start at 05:30" or "by 6 am".
create or replace function private.tells_time(p_text text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_text ~* '\d{1,2}[:.]\d{2}|\d\s*[ap]\.?m\y', false);
$$;

-- A shared plan as riders see it who haven't joined: the days, roads and halts, but not when the crew is where.
-- Only while the ride is open to them. Null if they may not see it.
create or replace function private.plan_preview(p_itinerary_id uuid)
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
create or replace function public.shared_plan(p_ride_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case
    when private.is_ride_member(p_ride_id) or private.is_ride_host(p_ride_id) then jsonb_build_object(
      'id', i.id, 'ride_id', i.ride_id, 'shared_at', i.shared_at, 'created_at', i.created_at, 'content', i.content
    )
    else private.plan_preview(i.id)
  end
  from public.itineraries i where i.ride_id = p_ride_id and i.shared_at is not null;
$$;

-- Someone who hasn't joined can report a plan. The copy then holds what they could see.
create or replace function private.keep_evidence()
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

revoke execute on function public.shared_plan(uuid) from public, anon;
grant execute on function public.shared_plan(uuid) to authenticated, service_role;

commit;
notify pgrst, 'reload schema';
