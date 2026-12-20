-- Apply after delete-anime.sql and delete-episode.sql. Substitute the approved Auth UUID privately.
create table catalog_private.library_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users(id) on delete cascade
);
revoke all on catalog_private.library_owner from public, anon, authenticated;
insert into catalog_private.library_owner(user_id) values ('APPROVED_AUTH_UUID');

create function catalog_private.require_library_owner() returns void
language plpgsql set search_path = '' as $$
begin
  if auth.role() = 'service_role' then return; end if;
  if auth.role() is distinct from 'authenticated' or not exists (
    select 1 from catalog_private.library_owner o join auth.users u on u.id = o.user_id
    where o.user_id = auth.uid() and u.email_confirmed_at is not null and u.deleted_at is null
  ) then raise insufficient_privilege; end if;
end
$$;
revoke all on function catalog_private.require_library_owner() from public, anon, authenticated;

create function public.library_admin_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform catalog_private.require_library_owner();
  return jsonb_build_object(
    'revision', public.read_catalog_revision(),
    'pending', (select count(*) from catalog_private.pending_video_deletions),
    'anime', coalesce((select jsonb_agg(jsonb_build_object(
      'id', a.id, 'title', coalesce(nullif(a.title,''), '#' || a.id),
      'numbers', coalesce((select jsonb_agg(e.number order by e.position)
        from public.episodes e where e.anime_id = a.id), '[]'::jsonb)
    ) order by a.title,a.id) from public.animes a), '[]'::jsonb)
  );
end
$$;

-- Retain both deletion transactions, including revision checks and shared-file safeguards.
do $$
declare fn regprocedure; src text;
  guard constant text := 'if auth.role() is distinct from ''service_role'' then raise insufficient_privilege; end if;';
begin
  foreach fn in array array['public.admin_delete_anime(bigint,bigint)'::regprocedure,
                          'public.admin_delete_episode(bigint,text,bigint)'::regprocedure] loop
    src := pg_get_functiondef(fn);
    if strpos(src,guard) = 0 then raise exception 'Unexpected guard in %', fn; end if;
    execute replace(src,guard,'perform catalog_private.require_library_owner();');
  end loop;
end
$$;
revoke all on function public.library_admin_list() from public, anon;
grant execute on function public.library_admin_list(), public.admin_delete_anime(bigint,bigint),
  public.admin_delete_episode(bigint,text,bigint) to authenticated;
