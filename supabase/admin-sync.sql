create or replace function public.admin_sync_authorized() returns boolean
language plpgsql security definer stable set search_path='' as $$
begin
 perform catalog_private.require_library_owner();
 return true;
end $$;
revoke all on function public.admin_sync_authorized() from public,anon;
grant execute on function public.admin_sync_authorized() to authenticated;