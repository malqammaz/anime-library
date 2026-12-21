CREATE OR REPLACE FUNCTION public.library_admin_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 perform catalog_private.require_library_owner();
 return jsonb_build_object(
  'revision',public.read_catalog_revision(),
  'pending',(select count(*) from catalog_private.pending_video_deletions),
  'requests',(select count(*) from catalog_private.sync_requests),
  'reports',coalesce((select jsonb_agg(t order by t.id desc) from
     (select * from catalog_private.sync_reports order by id desc limit 10)t),'[]'),
  'backups',coalesce((select jsonb_agg(jsonb_build_object('id',id,'at',saved_at,'count',jsonb_array_length(episodes)) order by id desc)
      from catalog_private.library_backups),'[]'),
  'anime',coalesce((select jsonb_agg(jsonb_build_object(
   'id',a.id,'title',coalesce(nullif(a.title,''),'#'||a.id),'sources',a.source_urls,
   'status',a.details->>'status','series',a.details->>'series','next',a.details->>'next_episode_at',
   'cover',a.details->>'custom_cover','preferred',a.details->>'preferred_provider',
   'error',a.details->>'last_error','synced',a.details->>'last_synced_at','total',a.details->'total_episodes',
   'numbers',coalesce((select jsonb_agg(e.number order by e.position) from public.episodes e where e.anime_id=a.id),'[]'),
   'unmirrored',coalesce((select jsonb_agg(e.number order by e.position) from public.episodes e where e.anime_id=a.id
      and not exists(select from jsonb_array_elements(e.links) l where l->>'type'='github-video')),'[]')
  ) order by a.title,a.id) from public.animes a),'[]')
 );
end $function$;
CREATE OR REPLACE FUNCTION public.library_admin_action(operation text, expected_revision bigint, payload jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 target bigint:=(payload->>'id')::bigint;
 opts jsonb; provider text; cover text; pref text; rev bigint; name text; urls jsonb; snap catalog_private.library_backups%rowtype;
begin
 perform catalog_private.require_library_owner();
 select revision into strict rev from catalog_private.relational_catalog_state where id and initialized for update;
 if expected_revision is distinct from rev then return null; end if;
 if operation='edit' then
   name:=btrim(payload->>'title');
   urls:=jsonb_build_object('yalanime',nullif(btrim(payload->>'yalanime'),''),'anime_slayer',nullif(btrim(payload->>'anime_slayer'),''));
   if payload ? 'anime4up' then
     urls:=urls || jsonb_build_object('anime4up',nullif(btrim(payload->>'anime4up'),''));
   end if;
   if name is null or length(name) not between 1 and 250
     or (urls->>'yalanime' is null and urls->>'anime_slayer' is null and urls->>'anime4up' is null)
     or urls->>'anime4up' !~ '^https://anime4up[.]boats/[?]anime=[a-f0-9]{12}(&ep=[0-9]+([.][0-9]+)?)?$'
     or urls->>'yalanime' !~ '^https://(www[.])?yalanime[.]com/anime/[^/?#[:space:]]+/?$'
     or urls->>'anime_slayer' !~ '^https://animeslayer[.]to/e/[a-zA-Z0-9_-]+/?$'
     then raise exception 'Invalid title or source URL'; end if;
   if exists(select from public.animes a where a.id is distinct from target and
     (a.source_urls->>'yalanime'=urls->>'yalanime' or a.source_urls->>'anime_slayer'=urls->>'anime_slayer'))
     then raise exception 'Duplicate source URL'; end if;
   rev:=public.edit_anime_sources(target,rev,urls,name);
   if target is not null then update public.animes set title=name where id=target; end if;
   if payload ? 'settings' then
     if target is null then
       select id into strict target from public.animes where source_urls=urls;
     end if;
     declare s jsonb := payload->'settings';
     begin
       cover:=nullif(btrim(s->>'cover'),'');
       pref:=nullif(s->>'preferred','');
       if jsonb_typeof(s) is distinct from 'object' or coalesce(s->>'status','') not in ('ongoing','completed','paused')
         or length(s->>'series')>150 or (s->>'total') !~ '^[1-9][0-9]{0,3}$|^10000$'
         or (s->>'next') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
         or length(cover)>2048 or cover !~ '^https://[a-zA-Z0-9.-]+(/[^[:space:]]*)?$'
         or (pref is not null and (pref not in ('yalanime','anime_slayer','anime4up') or urls->>pref is null))
         then raise exception 'Invalid anime settings'; end if;
       perform (s->>'next')::timestamptz;
       select coalesce(details->'provider_options','{}') into opts from public.animes where id=target;
       foreach provider in array array['yalanime','anime_slayer','anime4up'] loop
         opts:=opts #- array[provider,'priority'];
       end loop;
       if pref is not null then
         opts:=opts || jsonb_build_object(pref,coalesce(opts->pref,'{}') || '{"priority":0}'::jsonb);
       end if;
       update public.animes set
         image_url=coalesce(cover,details->>'original_cover',image_url),
         details=(coalesce(details,'{}')-array['series','total_episodes','next_episode_at','custom_cover','original_cover','preferred_provider'])
           || jsonb_strip_nulls(jsonb_build_object(
             'series',nullif(btrim(s->>'series'),''),'status',s->>'status',
             'total_episodes',(s->>'total')::int,'next_episode_at',s->>'next',
             'custom_cover',cover,'original_cover',case when cover is not null then coalesce(details->>'original_cover',image_url) end,
             'preferred_provider',pref,'provider_options',opts))
         where id=target;
     end;
   end if;
   return rev;
 elsif operation='sync' then
   if payload->>'episode' is not null and (target is null or payload->>'episode' !~ '^[0-9]{1,5}([.][0-9]{1,3})?$')
     then raise exception 'Invalid episode'; end if;
   if not exists(select from catalog_private.sync_requests q where q.anime_id is not distinct from target
       and q.episode is not distinct from payload->>'episode') then
     insert into catalog_private.sync_requests(anime_id,episode) values(target,payload->>'episode');
   end if;
   return rev;
 elsif operation='backup' then
   insert into catalog_private.library_backups(shows,episodes) values
     (coalesce((select jsonb_agg(to_jsonb(a)) from public.animes a),'[]'),
      coalesce((select jsonb_agg(to_jsonb(e)) from public.episodes e),'[]'));
   return rev;
 elsif operation='restore_missing' then
   select * into strict snap from catalog_private.library_backups where id=(payload->>'backup')::bigint;
   insert into public.animes overriding system value
     select * from jsonb_populate_recordset(null::public.animes,snap.shows) on conflict(id) do nothing;
   insert into public.episodes overriding system value
     select * from jsonb_populate_recordset(null::public.episodes,snap.episodes) on conflict(anime_id,number) do nothing;
   delete from catalog_private.pending_video_deletions q where exists
     (select from public.episodes e,jsonb_array_elements(e.links) l where l->>'url'=q.url);
   update catalog_private.relational_catalog_state set revision=revision+1 where id returning revision into rev;
   return rev;
 end if;
 raise exception 'Unknown operation';
end $function$;
