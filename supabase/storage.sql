-- Create private bucket for work order photos
insert into storage.buckets (id, name, public)
values ('work-order-photos', 'work-order-photos', false)
on conflict (id) do update set public = excluded.public;

-- Allow authenticated users to read only photos in their own folder: {auth.uid()}/...
drop policy if exists "Public can view photos" on storage.objects;
drop policy if exists "work_order_photos_select" on storage.objects;
drop policy if exists "work_order_photos_select_own" on storage.objects;
create policy "work_order_photos_select_own"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'work-order-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

-- Allow authenticated users to upload only to their own folder: {auth.uid()}/...
drop policy if exists "work_order_photos_insert_own_folder" on storage.objects;
create policy "work_order_photos_insert_own_folder"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'work-order-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);

-- Allow authenticated users to update only files in their own folder
drop policy if exists "work_order_photos_update_own_folder" on storage.objects;
create policy "work_order_photos_update_own_folder"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'work-order-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'work-order-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);

-- Allow authenticated users to delete only files in their own folder
drop policy if exists "work_order_photos_delete_own_folder" on storage.objects;
create policy "work_order_photos_delete_own_folder"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'work-order-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);
