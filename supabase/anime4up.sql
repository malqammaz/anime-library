-- Apply after library-operations.sql. An episode URL and its series use the same ID.
create unique index if not exists anime4up_series_id on public.animes
  (nullif(split_part(source_urls->>'anime4up','&',1),''));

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
