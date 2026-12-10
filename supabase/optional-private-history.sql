-- OPTIONAL: Run only after creating a Supabase Auth user and adding its UUID
-- to the allowlist using history-writers.sql, then enable the trigger. Public reads remain available.
-- The shared account can be used on all devices. No separate profile is required.
begin;
create table if not exists catalog_private.history_writers(user_id uuid primary key);
alter table catalog_private.history_writers enable row level security;
revoke all on catalog_private.history_writers from public,anon,authenticated;
create or replace function catalog_private.require_history_writer()
returns trigger language plpgsql security definer set search_path=''
as $$
declare claims jsonb; subject uuid;
begin
  claims:=coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb;
  -- Direct maintenance and service-role operations remain possible.
  if coalesce(claims->>'role','') not in ('anon','authenticated') and current_setting('role',true) not in ('anon','authenticated') then
    if TG_OP='DELETE' then return OLD; else return NEW; end if;
  end if;
  if claims->>'role'='authenticated' then
    subject:=nullif(claims->>'sub','')::uuid;
    if exists(select 1 from catalog_private.history_writers where user_id=subject) then
      if TG_OP='DELETE' then return OLD; else return NEW; end if;
    end if;
  end if;
  raise insufficient_privilege using message='Sign in with an authorized library account';
end;
$$;
revoke all on function catalog_private.require_history_writer() from public,anon,authenticated;
-- Deliberately fail closed if no authorized account exists; no triggers are installed.
do $$ begin
  if not exists(select 1 from catalog_private.history_writers) then
    raise exception 'Add the authorized Auth user UUID to catalog_private.history_writers before enabling protection';
  end if;
end $$;
drop trigger if exists restrict_shared_history_writes on catalog_private.shared_watched_episodes;
create trigger restrict_shared_history_writes before insert or update or delete on catalog_private.shared_watched_episodes for each row execute function catalog_private.require_history_writer();
drop trigger if exists restrict_playback_writes on catalog_private.episode_playback_progress;
create trigger restrict_playback_writes before insert or update or delete on catalog_private.episode_playback_progress for each row execute function catalog_private.require_history_writer();
commit;
