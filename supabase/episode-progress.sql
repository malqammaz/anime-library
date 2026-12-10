begin;

create table if not exists catalog_private.episode_playback_progress (
  episode_key text primary key check (octet_length(episode_key) between 1 and 1024),
  position_seconds integer not null check (position_seconds between 0 and 86400),
  updated_at timestamptz not null default now()
);

alter table catalog_private.episode_playback_progress enable row level security;
revoke all on catalog_private.episode_playback_progress from public, anon, authenticated;

create or replace function public.public_episode_progress(episode text, seconds integer default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if episode is null or octet_length(episode) not between 1 and 1024
     or seconds < 0 or seconds > 86400 then
    raise invalid_parameter_value;
  end if;

  if seconds is null then
    return coalesce((
      select position_seconds from catalog_private.episode_playback_progress
      where episode_key = episode
    ), 0);
  end if;

  insert into catalog_private.episode_playback_progress (episode_key, position_seconds)
  values (episode, seconds)
  on conflict (episode_key) do update
    set position_seconds = excluded.position_seconds, updated_at = now();

  return seconds;
end;
$$;

revoke all on function public.public_episode_progress(text, integer) from public;
grant execute on function public.public_episode_progress(text, integer) to anon, authenticated;
commit;
