\ir ../supabase/latest-episodes.sql
\ir ../supabase/multiple-source-urls.sql
begin;
do $$
declare
  rev bigint := (public.read_relational_catalog()->>'revision')::bigint;
  doc jsonb;
  urls jsonb := '{"yalanime":"https://yalanime.com/anime/a","anime_slayer":null,"future":"keep"}';
begin
  rev := public.edit_anime_sources(1, rev, urls, null);
  doc := public.read_relational_catalog()->'document';
  if doc#>'{anime,0,source_urls}' is distinct from urls then raise exception 'Wrong source map'; end if;
  if public.edit_anime_sources(1, rev-1, '{}', null) is not null then raise exception 'Stale edit'; end if;
  rev := catalog_private.replace_relational_catalog(rev, '{"anime":[{"catalogId":1,"title":"Changed"}]}');
  if (select source_urls from public.animes where id=1) is distinct from urls or
    not exists(select from public.episodes where anime_id=1) then raise exception 'Metadata lost data'; end if;
  rev := public.edit_anime_sources(1, rev, '{"yalanime":null}', null);
  if (select source_urls from public.animes where id=1) is distinct from (urls || '{"yalanime":null}') then raise exception 'Edit lost keys'; end if;
  perform public.edit_anime_sources(null, rev, urls, 'New');
  if not exists(select from public.animes where title='New' and source_urls=urls) then raise exception 'Insert failed'; end if;
end $$;
rollback;
