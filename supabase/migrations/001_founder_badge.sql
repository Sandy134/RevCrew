-- Founder badge. Only for projects created before this column was added to schema.sql.
-- Riders can read it but not change it: it is not in the update grant on public.profiles.
alter table public.profiles add column if not exists is_founder boolean not null default false;
