begin;

-- Existing rows have no recorded insertion order. Assign order to future inserts.
alter table public.episodes add column added_order bigint;
create sequence public.episode_added_order_seq owned by public.episodes.added_order;
alter table public.episodes alter column added_order
  set default nextval('public.episode_added_order_seq'::regclass);

create or replace function public.read_relational_catalog()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('revision', revision, 'document', jsonb_build_object(
    'anime', coalesce((
      select jsonb_agg(
        a.details || jsonb_strip_nulls(jsonb_build_object(
          'catalogId', a.id, 'title', a.title, 'image', a.image_url
        )) || jsonb_build_object('source_urls', coalesce(a.source_urls, '{}'::jsonb), 'episodes', coalesce((
          select jsonb_agg((e.details - 'addedOrder') || jsonb_strip_nulls(jsonb_build_object(
            'title', e.title, 'links', e.links, 'addedOrder', e.added_order
          )) order by e.position)
          from public.episodes e where e.anime_id = a.id
        ), '[]'::jsonb))
        order by a.id
      ) from public.animes a
    ), '[]'::jsonb)
  ))
  from catalog_private.relational_catalog_state where id and initialized;
$$;

commit;
