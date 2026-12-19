begin;

create table if not exists public.animes (
  id bigint generated always as identity primary key,
  title text,
  source_urls jsonb not null default '{}' check (jsonb_typeof(source_urls) = 'object'),
  image_url text,
  details jsonb not null default '{}'
);
create table if not exists public.episodes (
  anime_id bigint not null references public.animes(id) on delete cascade,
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
insert into catalog_private.relational_catalog_state (id, initialized) values (true, true) on conflict do nothing;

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
          'catalogId', a.id, 'title', a.title, 'image', a.image_url
        )) || jsonb_build_object('source_urls', coalesce(a.source_urls, '{}'::jsonb), 'episodes', coalesce((
          select jsonb_agg(e.details || jsonb_strip_nulls(jsonb_build_object(
            'title', e.title, 'links', e.links
          )) order by e.position)
          from public.episodes e where e.anime_id = a.id
        ), '[]'::jsonb))
        order by a.id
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
  anime_id_value bigint;
  episode_number text;
  processed_anime_ids bigint[] := '{}';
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

  for anime_item in select value from jsonb_array_elements(document->'anime') loop
    if anime_item.value ? 'catalogId' then
      select id into strict anime_id_value from public.animes
        where id = (anime_item.value->>'catalogId')::bigint;
      update public.animes
        set title = anime_item.value->>'title',
          image_url = anime_item.value->>'image',
          details = anime_item.value - array['catalogId', 'episodes', 'title', 'source_urls', 'image']
        where id = anime_id_value;
    else
      insert into public.animes (title, source_urls, image_url, details)
      values (anime_item.value->>'title', coalesce(anime_item.value->'source_urls', '{}'::jsonb), anime_item.value->>'image',
        anime_item.value - array['episodes', 'title', 'source_urls', 'image'])
      returning id into anime_id_value;
    end if;
    if anime_id_value = any(processed_anime_ids) then
      raise invalid_parameter_value using message = 'Duplicate anime identifier';
    end if;
    processed_anime_ids := array_append(processed_anime_ids, anime_id_value);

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
      values (anime_id_value, episode_number, episode_item.ordinality, episode_item.value->>'title',
        episode_item.value->'links', episode_item.value - array['title', 'links'])
      on conflict (anime_id, number) do update set position = excluded.position,
        title = excluded.title, links = excluded.links, details = excluded.details;
    end loop;
  end loop;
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

-- Only the local admin server can submit explicit provider edits.
create or replace function public.edit_anime_sources(target_id bigint, expected_revision bigint, changes jsonb, new_title text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare next_revision bigint;
begin
  if jsonb_typeof(changes) is distinct from 'object' then raise exception 'Expected provider map'; end if;
  update catalog_private.relational_catalog_state set revision = revision + 1
    where id and initialized and revision = expected_revision returning revision into next_revision;
  if not found then return null; end if;
  if target_id is null then
    insert into public.animes (title, source_urls) values (nullif(trim(new_title), ''), changes);
  else
    update public.animes set source_urls = coalesce(source_urls, '{}'::jsonb) || changes where id = target_id;
    if not found then raise exception 'Missing anime'; end if;
  end if;
  return next_revision;
end;
$$;
revoke all on function public.edit_anime_sources(bigint,bigint,jsonb,text) from public, anon, authenticated;
grant execute on function public.edit_anime_sources(bigint,bigint,jsonb,text) to service_role;

commit;
