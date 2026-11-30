begin;

create schema if not exists catalog_private;
create table if not exists catalog_private.watch_pairing (
  id boolean primary key default true check (id),
  token_hash bytea not null
);
create table if not exists catalog_private.shared_watched_episodes (
  episode_key text primary key check (octet_length(episode_key) between 1 and 1024),
  watched_at timestamptz not null default now()
);
alter table catalog_private.watch_pairing enable row level security;
alter table catalog_private.shared_watched_episodes enable row level security;
revoke all on catalog_private.watch_pairing, catalog_private.shared_watched_episodes from public, anon, authenticated;

create or replace function public.shared_watch_history(pairing_code text, episode text default null, watched boolean default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  if pairing_code is null or pairing_code !~ '^[0-9a-f]{64}$' or not exists (
    select 1 from catalog_private.watch_pairing
    where token_hash = sha256(convert_to(pairing_code, 'UTF8'))
  ) then
    raise insufficient_privilege using message = 'Invalid pairing code';
  end if;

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

revoke all on function public.shared_watch_history(text, text, boolean) from public;
grant execute on function public.shared_watch_history(text, text, boolean) to anon, authenticated;

-- Returns the code only when it is created. Keep it private.
with code as materialized (
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') as value
), inserted as (
  insert into catalog_private.watch_pairing (token_hash)
  select sha256(convert_to(value, 'UTF8')) from code
  on conflict (id) do nothing
  returning id
)
select value as pairing_code from code cross join inserted;

commit;
