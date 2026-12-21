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
   'image',a.image_url,'cover',a.details->>'custom_cover','preferred',a.details->>'preferred_provider',
   'error',a.details->>'last_error','synced',a.details->>'last_synced_at','total',a.details->'total_episodes',
   'numbers',coalesce((select jsonb_agg(e.number order by e.position) from public.episodes e where e.anime_id=a.id),'[]'),
   'unmirrored',coalesce((select jsonb_agg(e.number order by e.position) from public.episodes e where e.anime_id=a.id
      and not exists(select from jsonb_array_elements(e.links) l where l->>'type'='github-video')),'[]')
  ) order by a.title,a.id) from public.animes a),'[]')
 );
end $function$;