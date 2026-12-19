-- Optional relational read models for the existing catalog. No row copies or new public grants.
begin;
create or replace view catalog_private.anime_sources with (security_invoker=true) as
select a.id as anime_id, s.key as provider, s.value as url,
 coalesce(a.details->'provider_options'->s.key->>'enabled','true') as enabled,
 a.details->'provider_options'->s.key->>'priority' as priority
from public.animes a cross join lateral jsonb_each_text(a.source_urls) s;
create or replace view catalog_private.episode_sources with (security_invoker=true) as
select e.anime_id, e.number, l->>'type' as type, l->>'source' as provider, l->>'url' as url
from public.episodes e cross join lateral jsonb_array_elements(e.links) l;
create or replace view catalog_private.sync_logs with (security_invoker=true) as
select a.id as anime_id, entry->>'at' as checked_at, entry->>'error' as error
from public.animes a cross join lateral jsonb_array_elements(a.details->'sync_log') entry;
revoke all on catalog_private.anime_sources,catalog_private.episode_sources,catalog_private.sync_logs from public,anon,authenticated;
commit;
