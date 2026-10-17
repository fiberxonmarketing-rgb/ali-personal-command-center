-- Baseline Northstar workspace table and authenticated per-user policies.
-- This historical baseline is intentionally non-destructive when replayed.
create table if not exists public.northstar_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  workspace jsonb not null default '{}'::jsonb,
  schema_version integer not null default 1 check (schema_version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint northstar_workspace_is_object check (jsonb_typeof(workspace) = 'object')
);
create or replace function public.set_northstar_workspace_updated_at()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at := now(); return new; end; $$;
revoke all on function public.set_northstar_workspace_updated_at() from public, anon, authenticated;
drop trigger if exists northstar_workspaces_set_updated_at on public.northstar_workspaces;
create trigger northstar_workspaces_set_updated_at before update on public.northstar_workspaces for each row execute function public.set_northstar_workspace_updated_at();
alter table public.northstar_workspaces enable row level security;
revoke all on table public.northstar_workspaces from anon, authenticated;
grant select, insert, update, delete on table public.northstar_workspaces to authenticated;
drop policy if exists "Users can read their own Northstar workspace" on public.northstar_workspaces;
drop policy if exists "Users can create their own Northstar workspace" on public.northstar_workspaces;
drop policy if exists "Users can update their own Northstar workspace" on public.northstar_workspaces;
drop policy if exists "Users can delete their own Northstar workspace" on public.northstar_workspaces;
create policy "Users can read their own Northstar workspace" on public.northstar_workspaces for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can create their own Northstar workspace" on public.northstar_workspaces for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users can update their own Northstar workspace" on public.northstar_workspaces for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users can delete their own Northstar workspace" on public.northstar_workspaces for delete to authenticated using ((select auth.uid()) = user_id);
