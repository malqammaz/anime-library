-- Keep season identity independent of provider metadata replaced by sync.
alter table public.animes
  add column season_parent bigint references public.animes(id) deferrable initially deferred,
  add column season_number integer,
  add constraint valid_season check (
    (season_parent is null and season_number is null) or
    (season_parent is not null and season_parent <> id and season_number is not null and season_number between 2 and 999)
  ),
  add constraint unique_season unique(season_parent, season_number);

-- Extend the existing owner-only RPCs without replacing deployment-specific logic.
do $migration$
declare
  original text;
  updated text;
begin
  original := pg_get_functiondef('public.library_admin_action(text,bigint,jsonb)'::regprocedure);
  updated := replace(original, 'perform (s->>''next'')::timestamptz;', $edit$
       perform (s->>'next')::timestamptz;
       if s ? 'seasonParent' then
         if s->>'seasonParent' is not null and (
           not exists(select from public.animes where id=(s->>'seasonParent')::bigint and season_parent is null)
           or exists(select from public.animes where season_parent=target)
         ) then raise exception 'Select a root series without creating nested links'; end if;
         update public.animes set season_parent=(s->>'seasonParent')::bigint,
           season_number=(s->>'seasonNumber')::integer where id=target;
       end if;
  $edit$);
  if updated=original then raise exception 'Unexpected admin action definition'; end if;
  execute updated;

  original := pg_get_functiondef('public.library_admin_list()'::regprocedure);
  updated := replace(original, '''sources'',a.source_urls', $list$'sources',a.source_urls,
    'seasonParent',a.season_parent,'seasonNumber',a.season_number$list$);
  if updated=original then raise exception 'Unexpected admin list definition'; end if;
  execute updated;

  -- Outside document so a catalog round trip never copies links into details.
  original := pg_get_functiondef('public.read_relational_catalog()'::regprocedure);
  updated := replace(original, '''revision'', revision,', $read$'revision', revision,
    'seasons', coalesce((select jsonb_object_agg(id,jsonb_build_object(
      'parent',season_parent::text,'number',season_number))
      from public.animes where season_parent is not null),'{}'::jsonb),$read$);
  if updated=original then raise exception 'Unexpected catalog definition'; end if;
  execute updated;
  update catalog_private.relational_catalog_state set revision=revision+1 where id;
end
$migration$;
