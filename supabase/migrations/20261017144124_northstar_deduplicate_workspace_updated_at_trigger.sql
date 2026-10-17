-- Keep the canonical baseline timestamp trigger and remove the duplicate added during cloud-sync setup.
do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.northstar_workspaces'::regclass
      and tgname = 'northstar_workspaces_set_updated_at'
      and not tgisinternal
  ) then
    create trigger northstar_workspaces_set_updated_at
      before update on public.northstar_workspaces
      for each row execute function public.set_northstar_workspace_updated_at();
  end if;
end $$;
drop trigger if exists set_northstar_workspace_updated_at on public.northstar_workspaces;
