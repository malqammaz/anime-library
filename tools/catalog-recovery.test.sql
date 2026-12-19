\set ON_ERROR_STOP on
create schema catalog_private;
create role anon;
create role authenticated;
create role service_role;
\ir ../supabase/relational-catalog.sql
\ir ../supabase/catalog-recovery.sql
insert into public.animes (title) values ('Fixture');
insert into public.episodes (anime_id, number, position, links) values (1, '1', 1, '[]');
do $$
declare before_rows jsonb;
begin
  select document into before_rows from jsonb_to_record(public.read_relational_catalog()) as x(document jsonb);
  begin
    perform public.maintain_anime_catalog('reset','incorrect');
    raise exception 'Missing confirmation accepted';
  exception when raise_exception then
    if sqlerrm <> 'Invalid catalog maintenance confirmation' then raise; end if;
  end;
  perform public.maintain_anime_catalog('reset','RESET CATALOG');
  if exists(select from public.animes) or exists(select from public.episodes) then raise exception 'Reset failed'; end if;
  perform public.maintain_anime_catalog('restore','RESTORE CATALOG');
  if before_rows is distinct from (public.read_relational_catalog()->'document') then raise exception 'Restore mismatch'; end if;
end $$;
\ir multiple-source-urls.test.sql
