-- 0010_storage_policies.sql
-- Private storage bucket 'item-photos' and user-scoped path policies

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'item-photos',
  'item-photos',
  false,
  5242880,
  array[
    'image/jpeg',
    'image/jpg',
    'image/pjpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/avif',
    'image/bmp',
    'image/heic',
    'image/heif'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users can upload item photos under own uid prefix" on storage.objects;
create policy "Users can upload item photos under own uid prefix"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'item-photos'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
  and (storage.foldername(name))[2] in ('lost', 'found')
);

drop policy if exists "Users can read own uploaded item photos" on storage.objects;
create policy "Users can read own uploaded item photos"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'item-photos'
  and (
    (storage.foldername(name))[1] = (select auth.uid()::text)
    or public.current_app_role() = 'admin'
  )
);

drop policy if exists "Users can delete own unreferenced item photos" on storage.objects;
create policy "Users can delete own unreferenced item photos"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'item-photos'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);
