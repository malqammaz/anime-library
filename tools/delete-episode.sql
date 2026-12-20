create function public.admin_delete_episode(
  target_id bigint, target_number text, expected_revision bigint, skip_sync boolean
) returns bigint language plpgsql security definer set search_path = '' as $$
declare
  next_revision bigint;
  removed_links jsonb;
begin
  if auth.role() is distinct from 'service_role' then raise insufficient_privilege; end if;
  update catalog_private.relational_catalog_state set revision = revision + 1
    where id and initialized and revision = expected_revision
    returning revision into next_revision;
  if not found then return null; end if;

  delete from public.episodes where anime_id = target_id and number = target_number
    returning links into removed_links;
  if not found then raise exception 'Episode missing'; end if;

  if skip_sync then
    update public.animes set details = jsonb_set(details, '{excluded_episodes}',
      coalesce(details->'excluded_episodes', '[]'::jsonb) || jsonb_build_array(target_number))
      where id = target_id;
  end if;

  insert into catalog_private.pending_video_deletions(url)
    select distinct link->>'url' from jsonb_array_elements(removed_links) link
    where link->>'type' = 'github-video'
      and link->>'url' like 'https://github.com/malqammaz/anime-library/releases/download/episode-videos/%'
      and not exists (select 1 from public.episodes e, jsonb_array_elements(e.links) ref
        where split_part(split_part(ref->>'url','?',1),'#',1) = link->>'url')
    on conflict do nothing;
  return next_revision;
end
$$;
revoke all on function public.admin_delete_episode(bigint,text,bigint,boolean) from public, anon, authenticated;
grant execute on function public.admin_delete_episode(bigint,text,bigint,boolean) to service_role;
