\set ON_ERROR_STOP on
\ir ../supabase/episode-progress-ui.sql
set role anon;
do $$
declare summary jsonb;
begin
  if public.public_episode_progress('fixture') <> 40 then raise exception 'Existing progress lost'; end if;
  perform public.save_episode_progress_details('fixture', 80, 1440);
  summary := public.public_episode_progress_summary();
  if (summary->'fixture'->>'position_seconds')::int is distinct from 80
    or (summary->'fixture'->>'duration_seconds')::int is distinct from 1440
    then raise exception 'Progress summary mismatch'; end if;
  perform public.public_episode_progress('fixture', 25);
  if (public.public_episode_progress_summary()->'fixture'->>'duration_seconds')::int is distinct from 1440
    then raise exception 'Legacy write lost duration'; end if;
  begin
    perform public.save_episode_progress_details('fixture', 25, 0);
    raise exception 'Invalid duration accepted';
  exception when invalid_parameter_value then null;
  end;
end $$;
reset role;
