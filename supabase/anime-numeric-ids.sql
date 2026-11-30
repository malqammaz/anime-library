begin;

-- Lock in the same order as the catalog writer.
lock table catalog_private.relational_catalog_state in exclusive mode;
lock table public.animes, public.episodes in access exclusive mode;

alter table public.animes add column numeric_id bigint;
with numbered as (
  select id, row_number() over (order by position, id) as numeric_id from public.animes
)
update public.animes a set numeric_id = n.numeric_id from numbered n where a.id = n.id;

alter table public.episodes add column numeric_anime_id bigint;
update public.episodes e
set numeric_anime_id = a.numeric_id
from public.animes a where e.anime_id = a.id;
alter table public.episodes alter column numeric_anime_id set not null;

alter table public.episodes drop constraint episodes_anime_id_fkey;
alter table public.episodes drop constraint episodes_pkey;
alter table public.animes drop constraint animes_pkey;
alter table public.episodes drop column anime_id;
alter table public.animes drop column id, drop column position;
alter table public.animes rename column numeric_id to id;
alter table public.episodes rename column numeric_anime_id to anime_id;

alter table public.animes alter column id set not null;
alter table public.animes alter column id add generated always as identity;
select setval(pg_get_serial_sequence('public.animes', 'id'), coalesce(max(id), 0) + 1, false)
from public.animes;
alter table public.animes add primary key (id);
alter table public.episodes add primary key (anime_id, number);
alter table public.episodes add foreign key (anime_id) references public.animes(id) on delete cascade;

-- Reject any workflow snapshot read before the migration.
update catalog_private.relational_catalog_state set revision = revision + 1 where id;

create or replace function public.read_relational_catalog()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('revision', revision, 'document', jsonb_build_object(
    'anime', coalesce((
      select jsonb_agg(
        a.details || jsonb_strip_nulls(jsonb_build_object(
          'catalogId', a.id, 'title', a.title, 'animeUrl', a.source_url, 'image', a.image_url
        )) || jsonb_build_object('episodes', coalesce((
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

create or replace function catalog_private.replace_relational_catalog(expected_revision bigint, document jsonb)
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
        set title = anime_item.value->>'title', source_url = anime_item.value->>'animeUrl',
          image_url = anime_item.value->>'image',
          details = anime_item.value - array['catalogId', 'episodes', 'title', 'animeUrl', 'image']
        where id = anime_id_value;
    else
      insert into public.animes (title, source_url, image_url, details)
      values (anime_item.value->>'title', anime_item.value->>'animeUrl', anime_item.value->>'image',
        anime_item.value - array['episodes', 'title', 'animeUrl', 'image'])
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
    delete from public.episodes where anime_id = anime_id_value and not (number = any(episode_numbers));
  end loop;
  delete from public.animes where not (id = any(processed_anime_ids));
  return next_revision;
end;
$$;

commit;
