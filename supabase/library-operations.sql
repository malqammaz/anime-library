-- Apply after multiple-source-urls, delete-anime, delete-episode, pages-admin.
create or replace function public.sync_checkpoint(expected_revision bigint, changes jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare next_revision bigint; item jsonb; m jsonb; patch jsonb; ep jsonb; target bigint;
begin
  if auth.role() is distinct from 'service_role' then raise insufficient_privilege; end if;
  update catalog_private.relational_catalog_state set revision=revision+1
    where id and initialized and revision=expected_revision returning revision into next_revision;
  if not found then return null; end if;
  for item in select value from jsonb_array_elements(changes) loop
    m:=item->'metadata';
    target:=(m->>'catalogId')::bigint;
    update public.animes set title=m->>'title', image_url=m->>'image',
      details=m-array['catalogId','title','image','source_urls','episodes']
      where id=target;
    if not found then raise exception 'Missing series'; end if;
    for patch in select value from jsonb_array_elements(item->'changed') loop
      ep:=patch->'episode';
      if coalesce(jsonb_array_length(ep->'links'),0)=0 then raise exception 'Missing links'; end if;
      insert into public.episodes(anime_id,number,position,title,links,details)
        values(target,ep->>'number',(patch->>'position')::integer,ep->>'title',ep->'links',
          ep-array['links','title','addedOrder','fallbackOnly'])
        on conflict(anime_id,number) do update set position=excluded.position,
          title=excluded.title,links=excluded.links,details=excluded.details;
    end loop;
  end loop;
  return next_revision;
end $$;
revoke all on function public.sync_checkpoint(bigint,jsonb) from public,anon,authenticated;
grant execute on function public.sync_checkpoint(bigint,jsonb) to service_role;

create table if not exists catalog_private.library_backups(
 id bigint generated always as identity primary key, saved_at timestamptz default now(),
 shows jsonb not null, episodes jsonb not null
);
create table if not exists catalog_private.sync_reports(
 id bigint generated always as identity primary key, saved_at timestamptz default now(), report jsonb not null
);
create table if not exists catalog_private.sync_requests(
 id bigint generated always as identity primary key, anime_id bigint references public.animes(id) on delete cascade,
 episode text, created_at timestamptz default now()
);
revoke all on catalog_private.library_backups,catalog_private.sync_reports,catalog_private.sync_requests from public,anon,authenticated;

create or replace function public.sync_operations(result jsonb default null, finished bigint[] default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
 if auth.role() is distinct from 'service_role' then raise insufficient_privilege; end if;
 if result is not null then
   insert into catalog_private.sync_reports(report) values(result);
   delete from catalog_private.sync_reports where id in
     (select id from catalog_private.sync_reports order by id desc offset 60);
   delete from catalog_private.sync_requests where id=any(finished);
 end if;
 return coalesce((select jsonb_agg(to_jsonb(q) order by id) from catalog_private.sync_requests q),'[]'::jsonb);
end $$;
revoke all on function public.sync_operations(jsonb,bigint[]) from public,anon,authenticated;
grant execute on function public.sync_operations(jsonb,bigint[]) to service_role;

create or replace function public.library_admin_action(operation text, expected_revision bigint, payload jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
 target bigint:=(payload->>'id')::bigint;
 rev bigint; name text; urls jsonb; snap catalog_private.library_backups%rowtype;
begin
 perform catalog_private.require_library_owner();
 select revision into strict rev from catalog_private.relational_catalog_state where id and initialized for update;
 if expected_revision is distinct from rev then return null; end if;
 if operation='edit' then
   name:=btrim(payload->>'title');
   urls:=jsonb_build_object('yalanime',nullif(btrim(payload->>'yalanime'),''),'anime_slayer',nullif(btrim(payload->>'anime_slayer'),''));
   if name is null or length(name) not between 1 and 250
     or (urls->>'yalanime' is null and urls->>'anime_slayer' is null)
     or urls->>'yalanime' !~ '^https://(www[.])?yalanime[.]com/anime/[^/?#[:space:]]+/?$'
     or urls->>'anime_slayer' !~ '^https://animeslayer[.]to/e/[a-zA-Z0-9_-]+/?$'
     then raise exception 'Invalid title or source URL'; end if;
   if exists(select from public.animes a where a.id is distinct from target and
     (a.source_urls->>'yalanime'=urls->>'yalanime' or a.source_urls->>'anime_slayer'=urls->>'anime_slayer'))
     then raise exception 'Duplicate source URL'; end if;
   rev:=public.edit_anime_sources(target,rev,urls,name);
   if target is not null then update public.animes set title=name where id=target; end if;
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
end $$;
revoke all on function public.library_admin_action(text,bigint,jsonb) from public,anon;
grant execute on function public.library_admin_action(text,bigint,jsonb) to authenticated;

create or replace function public.library_admin_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
   'error',a.details->>'last_error','synced',a.details->>'last_synced_at','total',a.details->'total_episodes',
   'numbers',coalesce((select jsonb_agg(e.number order by e.position) from public.episodes e where e.anime_id=a.id),'[]'),
   'unmirrored',coalesce((select jsonb_agg(e.number order by e.position) from public.episodes e where e.anime_id=a.id
      and not exists(select from jsonb_array_elements(e.links) l where l->>'type'='github-video')),'[]')
  ) order by a.title,a.id) from public.animes a),'[]')
 );
end $$;
revoke all on function public.library_admin_list() from public,anon;
grant execute on function public.library_admin_list() to authenticated;
