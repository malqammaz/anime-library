begin;

-- Apply after episode-progress.sql. Existing progress rows and RPC remain intact.
alter table catalog_private.episode_playback_progress
  add column if not exists duration_seconds integer
    check (duration_seconds between 1 and 86400);

create or replace function public.save_episode_progress_details(episode text, seconds integer, duration integer)
returns integer
language plpgsql security definer set search_path = ''
as $$
begin
  if seconds is null or duration is null or duration not between 1 and 86400 then
    raise invalid_parameter_value;
  end if;
  perform public.public_episode_progress(episode, seconds);
  update catalog_private.episode_playback_progress
  set duration_seconds = duration
  where episode_key = episode;
  return seconds;
end;
$$;

-- Shared library, deliberately no per-user identity. No table access is granted.
create or replace function public.public_episode_progress_summary()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_object_agg(episode_key, jsonb_build_object(
    'position_seconds', position_seconds,
    'duration_seconds', duration_seconds,
    'updated_at', updated_at
  )), '{}'::jsonb)
  from catalog_private.episode_playback_progress;
$$;

revoke all on function public.save_episode_progress_details(text, integer, integer) from public;
revoke all on function public.public_episode_progress_summary() from public;
grant execute on function public.save_episode_progress_details(text, integer, integer) to anon, authenticated;
grant execute on function public.public_episode_progress_summary() to anon, authenticated;
commit;
