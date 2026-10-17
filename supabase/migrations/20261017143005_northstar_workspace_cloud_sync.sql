-- Northstar workspace cloud sync baseline.
-- Safe to apply to the already-provisioned Northstar project: never drops or recreates workspace data.
create table if not exists public.northstar_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  workspace jsonb not null default '{}'::jsonb,
  schema_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint northstar_workspace_is_object check (jsonb_typeof(workspace) = 'object'),
  constraint northstar_workspaces_schema_version_check check (schema_version >= 1)
);

alter table public.northstar_workspaces
  add column if not exists workspace jsonb not null default '{}'::jsonb,
  add column if not exists schema_version integer not null default 1,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.northstar_workspaces'::regclass
      and conname = 'northstar_workspace_is_object'
  ) then
    alter table public.northstar_workspaces
      add constraint northstar_workspace_is_object
      check (jsonb_typeof(workspace) = 'object') not valid;
    alter table public.northstar_workspaces validate constraint northstar_workspace_is_object;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.northstar_workspaces'::regclass
      and conname = 'northstar_workspaces_schema_version_check'
  ) then
    alter table public.northstar_workspaces
      add constraint northstar_workspaces_schema_version_check
      check (schema_version >= 1) not valid;
    alter table public.northstar_workspaces validate constraint northstar_workspaces_schema_version_check;
  end if;
end $$;

alter table public.northstar_workspaces enable row level security;
revoke all on table public.northstar_workspaces from anon, authenticated;
grant select, insert, update, delete on table public.northstar_workspaces to authenticated;

drop policy if exists "Users can read their own Northstar workspace" on public.northstar_workspaces;
drop policy if exists "Users can create their own Northstar workspace" on public.northstar_workspaces;
drop policy if exists "Users can update their own Northstar workspace" on public.northstar_workspaces;
drop policy if exists "Users can delete their own Northstar workspace" on public.northstar_workspaces;

create policy "Users can read their own Northstar workspace"
  on public.northstar_workspaces for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can create their own Northstar workspace"
  on public.northstar_workspaces for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users can update their own Northstar workspace"
  on public.northstar_workspaces for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users can delete their own Northstar workspace"
  on public.northstar_workspaces for delete to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.set_northstar_workspace_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.set_northstar_workspace_updated_at() from public, anon, authenticated;

drop trigger if exists set_northstar_workspace_updated_at on public.northstar_workspaces;
create trigger set_northstar_workspace_updated_at
  before update on public.northstar_workspaces
  for each row execute function public.set_northstar_workspace_updated_at();

-- Private object storage for document binaries. Paths are <auth.uid()>/<document-id>.
insert into storage.buckets (id, name, public, file_size_limit)
values ('northstar-documents', 'northstar-documents', false, 26214400)
on conflict (id) do update
set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists "Northstar users can read their own documents" on storage.objects;
drop policy if exists "Northstar users can upload their own documents" on storage.objects;
drop policy if exists "Northstar users can update their own documents" on storage.objects;
drop policy if exists "Northstar users can delete their own documents" on storage.objects;

create policy "Northstar users can read their own documents"
  on storage.objects for select to authenticated
  using (bucket_id = 'northstar-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Northstar users can upload their own documents"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'northstar-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Northstar users can update their own documents"
  on storage.objects for update to authenticated
  using (bucket_id = 'northstar-documents' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'northstar-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Northstar users can delete their own documents"
  on storage.objects for delete to authenticated
  using (bucket_id = 'northstar-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
