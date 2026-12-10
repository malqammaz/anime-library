begin;
-- Preserve existing title-based keys; add stable keys only when the title match is unique.
with matches as (
  select w.episode_key,w.watched_at,
    format('[%s,%s]',to_json('id:'||a.id::text)::text,to_json(e.number)::text) as stable,
    count(*) over(partition by w.episode_key) as match_count
  from catalog_private.shared_watched_episodes w
  join public.animes a on a.title is not null
  join public.episodes e on e.anime_id=a.id
  where w.episode_key=format('[%s,%s]',to_json(lower(btrim(normalize(a.title,NFKC))))::text,to_json(btrim(normalize(e.number,NFKC)))::text)
)
insert into catalog_private.shared_watched_episodes(episode_key,watched_at)
select stable,watched_at from matches where match_count=1
on conflict(episode_key) do nothing;

create or replace function public.public_watch_history_v3(episode text default null, watched boolean default null, legacy text default null)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare matched_legacy text; matches_count integer;
begin
  if episode is null and watched is null and legacy is null then
    return public.public_watch_history();
  end if;
  if episode is null or watched is null or octet_length(episode) not between 1 and 1024 then raise invalid_parameter_value; end if;
  select format('[%s,%s]',to_json(lower(btrim(normalize(a.title,NFKC))))::text,to_json(btrim(normalize(e.number,NFKC)))::text)
    into matched_legacy
  from public.animes a join public.episodes e on e.anime_id=a.id
  where episode=format('[%s,%s]',to_json('id:'||a.id::text)::text,to_json(e.number)::text);
  if not found then raise invalid_parameter_value using message='Unknown episode identifier'; end if;
  if watched then
    insert into catalog_private.shared_watched_episodes(episode_key) values(episode) on conflict do nothing;
  else
    delete from catalog_private.shared_watched_episodes where episode_key=episode;
    select count(*) into matches_count from public.animes a join public.episodes e on e.anime_id=a.id
    where format('[%s,%s]',to_json(lower(btrim(normalize(a.title,NFKC))))::text,to_json(btrim(normalize(e.number,NFKC)))::text)=matched_legacy;
    if matches_count=1 then delete from catalog_private.shared_watched_episodes where episode_key=matched_legacy; end if;
  end if;
  return to_jsonb(watched);
end;
$$;
revoke all on function public.public_watch_history_v3(text,boolean,text) from public;
grant execute on function public.public_watch_history_v3(text,boolean,text) to anon,authenticated;
commit;
