-- A photo for a ride, picked by its host. Only for projects created before this was in schema.sql.
-- Run 008_plan_preview.sql first. Safe to run more than once.
begin;

-- The file in the ride-photos bucket: <host id>/<file>.jpg. Null = the app's own look.
-- Not a link, so a ride can never load a picture from somewhere else.
alter table public.rides
  add column if not exists photo_path text
    check (photo_path ~ '^[0-9a-f-]{36}/[0-9]+\.jpg$' and split_part(photo_path, '/', 1) = host_id::text);
grant insert (photo_path), update (photo_path) on public.rides to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ride-photos', 'ride-photos', true, 1048576, array['image/jpeg'])
on conflict (id) do nothing;

alter policy "read own files" on storage.objects
  using (bucket_id in ('avatars', 'ride-photos', 'listing-photos')
         and (storage.foldername(name))[1] = (select auth.uid())::text);
alter policy "upload own files" on storage.objects
  with check (bucket_id in ('avatars', 'ride-photos', 'listing-photos')
              and (storage.foldername(name))[1] = (select auth.uid())::text);
alter policy "replace own files" on storage.objects
  using (bucket_id in ('avatars', 'ride-photos', 'listing-photos')
         and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id in ('avatars', 'ride-photos', 'listing-photos')
              and (storage.foldername(name))[1] = (select auth.uid())::text);
alter policy "delete own files" on storage.objects
  using (bucket_id in ('avatars', 'ride-photos', 'listing-photos')
         and (storage.foldername(name))[1] = (select auth.uid())::text);

-- A reported ride keeps the name of its photo too.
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

commit;
notify pgrst, 'reload schema';
