-- Apply after library-operations.sql. All catalog writers take the revision lock first.
create unique index if not exists anime_yalanime_canonical
  on public.animes (nullif(rtrim(replace(btrim(source_urls->>'yalanime'),'https://www.','https://'),'/'),''));
create unique index if not exists anime_slayer_canonical
  on public.animes (nullif(rtrim(btrim(source_urls->>'anime_slayer'),'/'),''));

alter table catalog_private.pending_video_deletions
  add column if not exists claim_id uuid,
  add column if not exists claim_until timestamptz;

create or replace function public.claim_video_deletion(file_url text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare ticket uuid;
begin
  if auth.role() is distinct from 'service_role' then raise insufficient_privilege; end if;
  perform 1 from catalog_private.relational_catalog_state where id for update;
  update catalog_private.pending_video_deletions q
    set claim_id=gen_random_uuid(), claim_until=clock_timestamp()+interval '2 minutes'
    where q.url=file_url and (q.claim_until is null or q.claim_until<=clock_timestamp())
    and not exists (
      select from public.episodes e,jsonb_array_elements(e.links) l
      where split_part(split_part(l->>'url','?',1),'#',1)=q.url
    ) returning q.claim_id into ticket;
  return ticket;
end $$;

create or replace function public.finish_video_deletion(file_url text, ticket uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() is distinct from 'service_role' then raise insufficient_privilege; end if;
  delete from catalog_private.pending_video_deletions where url=file_url and claim_id=ticket;
  return found;
end $$;
revoke all on function public.claim_video_deletion(text), public.finish_video_deletion(text,uuid) from public,anon,authenticated;
grant execute on function public.claim_video_deletion(text), public.finish_video_deletion(text,uuid) to service_role;

-- Serialize restored references with cleanup. Roll back a conflicting restore atomically.
create or replace function catalog_private.protect_release_links()
returns trigger language plpgsql security definer set search_path = '' as $$
declare pending record;
begin
  for pending in
    select q.url,q.claim_until from catalog_private.pending_video_deletions q
    where exists (select from jsonb_array_elements(new.links) l
      where split_part(split_part(l->>'url','?',1),'#',1)=q.url)
    for update
  loop
    if pending.claim_until > clock_timestamp() then
      raise sqlstate 'PT409' using message='Release deletion in progress. Retry the restore shortly.';
    end if;
    delete from catalog_private.pending_video_deletions where url=pending.url;
  end loop;
  return new;
end $$;
revoke all on function catalog_private.protect_release_links() from public,anon,authenticated;
drop trigger if exists protect_release_links on public.episodes;
create trigger protect_release_links after insert or update of links on public.episodes
for each row execute function catalog_private.protect_release_links();
