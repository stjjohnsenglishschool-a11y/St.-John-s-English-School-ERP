-- Ensure public 'uploads' storage bucket exists for generated Salary Slip PDF links
insert into storage.buckets (id, name, public)
values ('uploads', 'uploads', true)
on conflict (id) do update set public = true;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'Public read uploads'
  ) then
    create policy "Public read uploads"
      on storage.objects for select
      using (bucket_id = 'uploads');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'Allow salary slip PDF uploads'
  ) then
    create policy "Allow salary slip PDF uploads"
      on storage.objects for insert
      with check (bucket_id = 'uploads');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'Allow salary slip PDF updates'
  ) then
    create policy "Allow salary slip PDF updates"
      on storage.objects for update
      using (bucket_id = 'uploads')
      with check (bucket_id = 'uploads');
  end if;
end $$;
