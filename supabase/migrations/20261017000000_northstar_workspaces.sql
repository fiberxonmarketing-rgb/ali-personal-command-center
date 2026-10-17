-- Northstar workspace baseline.
-- Idempotent intentionally: the live Northstar table was bootstrapped directly
-- before migration history was added. This migration must reconcile with that
-- existing schema without dropping the table or deleting workspace data.

create table if not exists public.northstar_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  workspace jsonb not null default '{}'::jsonb,
  schema_version integer not null default 1 check (schema_version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint northstar_workspace_is_object check (jsonb_typeof(workspace) = 'object')
);

alter table public.northstar_workspaces enable row level security;

drop policy if exists "Users can read their own Northstar workspace" on public.northstar_workspaces;
create policy "Users can read their own Northstar workspace"
  on public.northstar_workspaces for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own Northstar workspace" on public.northstar_workspaces;
create policy "Users can create their own Northstar workspace"
  on public.northstar_workspaces for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own Northstar workspace" on public.northstar_workspaces;
create policy "Users can update their own Northstar workspace"
  on public.northstar_workspaces for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own Northstar workspace" on public.northstar_workspaces;
create policy "Users can delete their own Northstar workspace"
  on public.northstar_workspaces for delete
  to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.northstar_workspaces to authenticated;
revoke all on public.northstar_workspaces from anon;

create or replace function public.set_northstar_workspace_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists northstar_workspaces_set_updated_at on public.northstar_workspaces;
create trigger northstar_workspaces_set_updated_at
before update on public.northstar_workspaces
for each row execute function public.set_northstar_workspace_updated_at();

comment on table public.northstar_workspaces is
  'Private per-user Northstar workspace snapshot. RLS must remain enabled.';
comment on column public.northstar_workspaces.workspace is
  'Versioned workspace JSON payload. Never overwrite populated local/cloud data without an explicit conflict choice.';
