-- End time, road distance and route line of a ride. Only for projects created before these were in schema.sql.
-- Safe to run more than once.
begin;
alter table public.rides
  add column if not exists ends_at     timestamptz check (ends_at > starts_at),
  add column if not exists distance_km numeric(7, 1) check (distance_km between 0 and 20000),
  add column if not exists route       text check (char_length(route) <= 20000);
grant insert (ends_at, distance_km, route), update (ends_at, distance_km, route) on public.rides to authenticated;
commit;
notify pgrst, 'reload schema';
