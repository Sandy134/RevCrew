-- Stops, round trips and riding time of a ride. Only for projects created before these were in schema.sql.
-- Run 002 first. Safe to run more than once.
begin;
alter table public.rides
  add column if not exists stops       jsonb not null default '[]'
    check (jsonb_typeof(stops) = 'array' and char_length(stops::text) <= 5000),
  add column if not exists round_trip  boolean not null default false,
  add column if not exists riding_min  integer check (riding_min between 0 and 100000);
grant insert (stops, round_trip, riding_min), update (stops, round_trip, riding_min) on public.rides to authenticated;
commit;
notify pgrst, 'reload schema';
