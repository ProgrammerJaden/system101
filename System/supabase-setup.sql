create table if not exists public.life_states (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.life_states enable row level security;

grant select, insert, update on public.life_states to authenticated;

drop policy if exists "Users can read their own life state" on public.life_states;
create policy "Users can read their own life state"
on public.life_states
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can create their own life state" on public.life_states;
create policy "Users can create their own life state"
on public.life_states
for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "Users can update their own life state" on public.life_states;
create policy "Users can update their own life state"
on public.life_states
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'notebook-attachments',
  'notebook-attachments',
  false,
  10485760,
  array[
    'image/png',
    'image/jpeg',
    'image/gif',
    'image/webp',
    'application/pdf',
    'text/plain',
    'text/csv',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users can read their own notebook attachments" on storage.objects;
create policy "Users can read their own notebook attachments"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'notebook-attachments'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users can upload their own notebook attachments" on storage.objects;
create policy "Users can upload their own notebook attachments"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'notebook-attachments'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users can delete their own notebook attachments" on storage.objects;
create policy "Users can delete their own notebook attachments"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'notebook-attachments'
  and (storage.foldername(name))[1] = auth.uid()::text
);
