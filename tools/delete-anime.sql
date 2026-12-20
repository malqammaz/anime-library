create table catalog_private.pending_video_deletions (
  url text primary key,
  queued_at timestamptz not null default now()
);
revoke all on catalog_private.pending_video_deletions from public, anon, authenticated;

create function public.admin_delete_anime(target_id bigint, expected_revision bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
declare next_revision bigint;
begin
  if auth.role() is distinct from 'service_role' then raise insufficient_privilege; end if;
  update catalog_private.relational_catalog_state set revision = revision + 1
    where id and initialized and revision = expected_revision
    returning revision into next_revision;
  if not found then return null; end if;

  insert into catalog_private.pending_video_deletions(url)
    select distinct link->>'url' from public.episodes e, jsonb_array_elements(e.links) link
    where e.anime_id = target_id and link->>'type' = 'github-video'
      and link->>'url' like 'https://github.com/malqammaz/anime-library/releases/download/episode-videos/%'
      and not exists (select 1 from public.episodes other, jsonb_array_elements(other.links) ref
        where other.anime_id <> target_id and split_part(split_part(ref->>'url','?',1),'#',1) = link->>'url')
    on conflict do nothing;
  delete from public.animes where id = target_id;
  if not found then raise exception 'Anime missing'; end if;
  return next_revision;
end
$$;

create function public.admin_video_cleanup(completed text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() is distinct from 'service_role' then raise insufficient_privilege; end if;
  delete from catalog_private.pending_video_deletions where url = any(completed);
  return coalesce((
    select jsonb_agg(q.url) from catalog_private.pending_video_deletions q
    where not exists (
      select 1 from public.episodes e, jsonb_array_elements(e.links) l
      where split_part(split_part(l->>'url','?',1),'#',1) = q.url
    )
  ), '[]'::jsonb);
end
$$;

revoke all on function public.admin_delete_anime(bigint,bigint), public.admin_video_cleanup(text[]) from public, anon, authenticated;
grant execute on function public.admin_delete_anime(bigint,bigint), public.admin_video_cleanup(text[]) to service_role;
