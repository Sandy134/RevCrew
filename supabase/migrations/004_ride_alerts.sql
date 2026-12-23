-- Riding area and push alerts for new rides. Only for projects created before these were in schema.sql.
-- Safe to run more than once. Also needs the project_url secret and the ride-alert Edge Function: see README.md.
begin;

create extension if not exists pg_net with schema extensions;

alter table public.rider_private
  add column if not exists area_name text check (char_length(area_name) between 1 and 200),
  alter column alert_radius_km set default 50;
-- Nobody could choose a radius before this, so 25 was only ever the old default.
update public.rider_private set alert_radius_km = 50 where alert_radius_km = 25 and lat is null;
grant update (area_name) on public.rider_private to authenticated;

drop function if exists public.push_targets_for_ride(uuid, double precision);
-- The area is chosen by the rider, not measured, so it doesn't get old.
alter table public.rider_private drop column if exists location_updated_at;

create or replace function public.claim_ride_alert(p_ride_id uuid)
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
revoke execute on function public.claim_ride_alert(uuid) from public, anon, authenticated;
grant execute on function public.claim_ride_alert(uuid) to service_role;

create or replace function private.request_ride_alert()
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
revoke execute on function private.request_ride_alert() from public;

drop trigger if exists rides_request_alert on public.rides;
create trigger rides_request_alert after insert on public.rides
  for each row execute function private.request_ride_alert();

commit;
notify pgrst, 'reload schema';
