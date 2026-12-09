begin;

create table if not exists catalog_private.reset_snapshots (
  reset_revision bigint primary key,
  created_at timestamptz not null default now(),
  anime_rows jsonb not null,
  episode_rows jsonb not null
);
revoke all on catalog_private.reset_snapshots from public, anon, authenticated;

create or replace function public.maintain_anime_catalog(operation text, confirmation text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  current_revision bigint;
  snapshot catalog_private.reset_snapshots%rowtype;
begin
  if operation is null or operation not in ('reset', 'restore') or
     confirmation is distinct from upper(operation) || ' CATALOG' then
    raise exception 'Invalid catalog maintenance confirmation';
  end if;
  select revision into strict current_revision
    from catalog_private.relational_catalog_state where id and initialized for update;
  lock table public.animes, public.episodes in share row exclusive mode;

  if operation = 'reset' then
    if not exists (select from public.animes) then raise exception 'Catalog already empty'; end if;
    insert into catalog_private.reset_snapshots (reset_revision, anime_rows, episode_rows)
    select current_revision + 1,
      (select jsonb_agg(to_jsonb(a)) from public.animes a),
      coalesce((select jsonb_agg(to_jsonb(e)) from public.episodes e), '[]'::jsonb);
    delete from public.animes;
  else
    if exists (select from public.animes) then raise exception 'Restore requires an empty catalog'; end if;
    select * into strict snapshot from catalog_private.reset_snapshots where reset_revision = current_revision;
    insert into public.animes overriding system value
      select * from jsonb_populate_recordset(null::public.animes, snapshot.anime_rows);
    insert into public.episodes overriding system value
      select * from jsonb_populate_recordset(null::public.episodes, snapshot.episode_rows);
  end if;

  update catalog_private.relational_catalog_state set revision = revision + 1 where id;
  return current_revision + 1;
end;
$$;
revoke all on function public.maintain_anime_catalog(text,text) from public, anon, authenticated;
grant execute on function public.maintain_anime_catalog(text,text) to service_role;
commit;
