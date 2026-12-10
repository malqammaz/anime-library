\set ON_ERROR_STOP on
\ir ../supabase/shared-watch-history.sql
insert into catalog_private.shared_watched_episodes(episode_key) values ('["fixture","1"]');
\ir ../supabase/watch-history-v3.sql
set role anon;
do $$ begin
  if not (public.public_watch_history_v3() ? '["id:1","1"]') then raise exception 'Legacy history not migrated'; end if;
  perform public.public_watch_history_v3('["id:1","1"]',false,'["fixture","1"]');
  if public.public_watch_history_v3() ? '["id:1","1"]' or public.public_watch_history_v3() ? '["fixture","1"]' then raise exception 'Unwatch failed'; end if;
  perform public.public_watch_history_v3('["id:1","1"]',true,'["fixture","1"]');
  begin
    perform public.public_watch_history_v3('["id:999","1"]',true,null);
    raise exception 'Unknown episode accepted';
  exception when invalid_parameter_value then null;
  end;
end $$;
reset role;
update public.animes set title='Renamed' where id=1;
do $$ begin
  if not (public.public_watch_history_v3() ? '["id:1","1"]') then raise exception 'Renaming lost history'; end if;
end $$;
\ir ../supabase/history-writers.sql
insert into catalog_private.history_writers(user_id) values ('00000000-0000-0000-0000-000000000001');
\ir ../supabase/optional-private-history.sql
set role anon;
select set_config('request.jwt.claims','{"role":"anon"}',false);
do $$ begin
  begin
    perform public.public_episode_progress('fixture',10);
    raise exception 'Anonymous progress write accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.public_watch_history_v3('["id:1","1"]',false,null);
    raise exception 'Anonymous history write accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$ begin
  begin
    perform public.public_episode_progress('fixture',10);
    raise exception 'Unauthorized progress write accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000001"}',false);
do $$ begin
  perform public.public_episode_progress('fixture',30);
  if public.public_episode_progress('fixture')<>30 then raise exception 'Authorized progress failed'; end if;
  perform public.public_watch_history_v3('["id:1","1"]',false,null);
  if public.public_watch_history_v3() ? '["id:1","1"]' then raise exception 'Authorized history failed'; end if;
end $$;
reset role;
