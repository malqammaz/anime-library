begin;

create table if not exists public.animes (
  id text primary key,
  position integer not null,
  title text,
  source_url text,
  image_url text,
  details jsonb not null default '{}'
);
create table if not exists public.episodes (
  anime_id text not null references public.animes(id) on delete cascade,
  number text not null,
  position integer not null,
  title text,
  links jsonb not null check (jsonb_typeof(links) = 'array'),
  details jsonb not null default '{}',
  primary key (anime_id, number)
);
create table if not exists catalog_private.relational_catalog_state (
  id boolean primary key default true check (id),
  revision bigint not null default 0,
  initialized boolean not null default false
);
insert into catalog_private.relational_catalog_state (id) values (true) on conflict do nothing;

alter table public.animes enable row level security;
alter table public.episodes enable row level security;
alter table catalog_private.relational_catalog_state enable row level security;
revoke all on public.animes, public.episodes, catalog_private.relational_catalog_state
  from public, anon, authenticated;
grant select on public.animes, public.episodes to anon, authenticated, service_role;
create policy anime_public_read on public.animes for select to anon, authenticated using (true);
create policy episodes_public_read on public.episodes for select to anon, authenticated using (true);

create function public.read_relational_catalog()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('revision', revision, 'document', jsonb_build_object(
    'anime', coalesce((
      select jsonb_agg(
        a.details || jsonb_strip_nulls(jsonb_build_object(
          'title', a.title, 'animeUrl', a.source_url, 'image', a.image_url
        )) || jsonb_build_object('episodes', coalesce((
          select jsonb_agg(e.details || jsonb_strip_nulls(jsonb_build_object(
            'title', e.title, 'links', e.links
          )) order by e.position)
          from public.episodes e where e.anime_id = a.id
        ), '[]'::jsonb))
        order by a.position
      ) from public.animes a
    ), '[]'::jsonb)
  ))
  from catalog_private.relational_catalog_state where id and initialized;
$$;

create function catalog_private.replace_relational_catalog(expected_revision bigint, document jsonb)
returns bigint
language plpgsql set search_path = ''
as $$
declare
  next_revision bigint;
  anime_item record;
  episode_item record;
  anime_key text;
  episode_number text;
  anime_keys text[] := '{}';
  episode_numbers text[];
begin
  if jsonb_typeof(document->'anime') is distinct from 'array' then
    raise invalid_parameter_value using message = 'Expected an anime array';
  end if;
  update catalog_private.relational_catalog_state
    set revision = revision + 1, initialized = true
    where id and revision = expected_revision
    returning revision into next_revision;
  if not found then return null; end if;

  for anime_item in select value, ordinality from jsonb_array_elements(document->'anime') with ordinality loop
    anime_key := coalesce('url:' || nullif(anime_item.value->>'animeUrl', ''),
      'title:' || nullif(coalesce(anime_item.value->>'title', anime_item.value->>'name'), ''));
    if anime_key is null or anime_key = any(anime_keys) then
      raise invalid_parameter_value using message = 'Missing or duplicate anime identifier';
    end if;
    anime_keys := array_append(anime_keys, anime_key);
    insert into public.animes (id, position, title, source_url, image_url, details)
    values (anime_key, anime_item.ordinality, anime_item.value->>'title', anime_item.value->>'animeUrl',
      anime_item.value->>'image', anime_item.value - array['episodes', 'title', 'animeUrl', 'image'])
    on conflict (id) do update set position = excluded.position, title = excluded.title,
      source_url = excluded.source_url, image_url = excluded.image_url, details = excluded.details;

    episode_numbers := '{}';
    for episode_item in select value, ordinality from jsonb_array_elements(
      coalesce(anime_item.value->'episodes', '[]'::jsonb)
    ) with ordinality loop
      episode_number := coalesce(episode_item.value->>'number', episode_item.ordinality::text);
      if episode_number = any(episode_numbers) then
        raise invalid_parameter_value using message = 'Duplicate episode number';
      end if;
      episode_numbers := array_append(episode_numbers, episode_number);
      insert into public.episodes (anime_id, number, position, title, links, details)
      values (anime_key, episode_number, episode_item.ordinality, episode_item.value->>'title',
        episode_item.value->'links', episode_item.value - array['title', 'links'])
      on conflict (anime_id, number) do update set position = excluded.position,
        title = excluded.title, links = excluded.links, details = excluded.details;
    end loop;
    delete from public.episodes where anime_id = anime_key and not (number = any(episode_numbers));
  end loop;
  delete from public.animes where not (id = any(anime_keys));
  return next_revision;
end;
$$;

revoke all on function catalog_private.replace_relational_catalog(bigint, jsonb) from public, anon, authenticated;

create function public.save_relational_catalog(expected_revision bigint, document jsonb)
returns bigint
language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and not catalog_private.is_admin() then
    raise insufficient_privilege;
  end if;
  return catalog_private.replace_relational_catalog(expected_revision, document);
end;
$$;

revoke all on function public.read_relational_catalog() from public;
revoke all on function public.save_relational_catalog(bigint, jsonb) from public, anon;
grant execute on function public.read_relational_catalog() to anon, authenticated, service_role;
grant execute on function public.save_relational_catalog(bigint, jsonb) to authenticated, service_role;

commit;
