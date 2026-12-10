\set ON_ERROR_STOP on
\ir ../supabase/episode-progress.sql
set role anon;
do $$
begin
  if public.public_episode_progress('fixture') <> 0 then raise exception 'Unexpected initial position'; end if;
  perform public.public_episode_progress('fixture', 100);
  if public.public_episode_progress('fixture') <> 100 then raise exception 'Position was not saved'; end if;
  perform public.public_episode_progress('fixture', 40);
  if public.public_episode_progress('fixture') <> 40 then raise exception 'Rewind was not saved'; end if;
  if public.public_episode_progress('other') <> 0 then raise exception 'Episode isolation failed'; end if;
end $$;
reset role;
