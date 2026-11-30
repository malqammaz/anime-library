begin;

create schema if not exists catalog_private;
create table if not exists catalog_private.shared_watched_episodes (
  episode_key text primary key check (octet_length(episode_key) between 1 and 1024),
  watched_at timestamptz not null default now()
);
alter table catalog_private.shared_watched_episodes enable row level security;
revoke all on catalog_private.shared_watched_episodes from public, anon, authenticated;

create or replace function public.public_watch_history(episode text default null, watched boolean default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  if episode is null and watched is null then
    return (select coalesce(jsonb_agg(episode_key order by episode_key), '[]'::jsonb)
      from catalog_private.shared_watched_episodes);
  end if;
  if episode is null or watched is null or octet_length(episode) not between 1 and 1024 then
    raise invalid_parameter_value;
  end if;
  if watched then
    insert into catalog_private.shared_watched_episodes (episode_key) values (episode)
    on conflict do nothing;
  else
    delete from catalog_private.shared_watched_episodes where episode_key = episode;
  end if;
  return to_jsonb(watched);
end;
$$;

revoke all on function public.public_watch_history(text, boolean) from public;
grant execute on function public.public_watch_history(text, boolean) to anon, authenticated;

commit;
