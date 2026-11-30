begin;

create schema if not exists catalog_private;
revoke all on schema catalog_private from public, anon, authenticated;

create table if not exists catalog_private.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table catalog_private.admins enable row level security;

create or replace function catalog_private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from catalog_private.admins where user_id = (select auth.uid())
  );
$$;
revoke all on function catalog_private.is_admin() from public;
grant usage on schema catalog_private to authenticated;
grant execute on function catalog_private.is_admin() to authenticated;

create table if not exists public.anime_catalog (
  id integer primary key check (id = 1),
  revision bigint not null default 0 check (revision >= 0),
  document jsonb not null check (
    jsonb_typeof(document) = 'object'
    and document ? 'anime'
    and jsonb_typeof(document->'anime') = 'array'
  )
);
alter table public.anime_catalog enable row level security;
revoke all on public.anime_catalog from public, anon, authenticated;
grant select on public.anime_catalog to anon, authenticated, service_role;
grant update (document, revision) on public.anime_catalog to authenticated, service_role;
grant insert on public.anime_catalog to service_role;

create policy catalog_read on public.anime_catalog for select to anon, authenticated using (true);
create policy catalog_update on public.anime_catalog for update to authenticated
  using ((select catalog_private.is_admin()))
  with check ((select catalog_private.is_admin()));

create or replace function public.is_anime_catalog_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select catalog_private.is_admin();
$$;
revoke all on function public.is_anime_catalog_admin() from public, anon;
grant execute on function public.is_anime_catalog_admin() to authenticated;

commit;
