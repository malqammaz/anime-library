-- Private queue. Discovery runs after the sync, outside catalog transactions.
create schema episode_push;
revoke all on schema episode_push from public, anon, authenticated;
create table episode_push.config (
  singleton boolean primary key default true check(singleton),
  public_key text not null, secret_id uuid not null
);
create table episode_push.events (
  id bigint generated always as identity primary key,
  anime_id bigint not null, episode text not null, added_at timestamptz not null,
  unique(anime_id,episode)
);
create table episode_push.devices (
  id uuid primary key default gen_random_uuid(),
  endpoint text unique not null, auth text not null, p256dh text not null,
  joined timestamptz not null default now(), delivered bigint not null default 0,
  refreshed timestamptz not null default now()
);
revoke all on all tables in schema episode_push from public,anon,authenticated;
alter table episode_push.config enable row level security;
alter table episode_push.devices enable row level security;
alter table episode_push.events enable row level security;

create function public.episode_push_key() returns text
language sql stable security definer set search_path = '' as $$
  select public_key from episode_push.config;
$$;

create function public.episode_push_register(device jsonb, remove_device boolean default false)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  dest text := device->>'endpoint';
  token text := device#>>'{keys,auth}';
  client_key text := device#>>'{keys,p256dh}';
begin
  if dest is null or length(dest)>2048 or dest !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)?push\.apple\.com|([a-z0-9-]+\.)?notify\.windows\.com)/[A-Za-z0-9_./~%:=?&+-]+$'
     or token is null or token !~ '^[a-zA-Z0-9_-]{22}$'
     or client_key is null or client_key !~ '^B[a-zA-Z0-9_-]{86}$' then
    raise exception 'Invalid push subscription';
  end if;
  if remove_device then
    delete from episode_push.devices where endpoint=dest and auth=token and p256dh=client_key;
    return true;
  end if;
  if public.episode_push_key() is null then raise exception 'Push not configured'; end if;
  perform pg_advisory_xact_lock(7262601);
  if (select count(*) from episode_push.devices)>=500 and not exists
    (select 1 from episode_push.devices where endpoint=dest) then raise exception 'Subscription limit'; end if;
  insert into episode_push.devices as d(endpoint,auth,p256dh) values(dest,token,client_key)
    on conflict(endpoint) do update set refreshed=now() where d.auth=token and d.p256dh=client_key;
  return found;
end;
$$;

-- The workflow generates the VAPID pair on first use. Only the service role
-- may initialize the key, retrieve pending subscriptions or acknowledge delivery.
create function public.episode_push_worker(op text, payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  sid uuid;
  result jsonb;
begin
  if op='setup' then
    perform pg_advisory_xact_lock(7262601);
    if not exists(select 1 from episode_push.config) then
      if coalesce(payload->>'publicKey','') !~ '^B[a-zA-Z0-9_-]{86}$' or
         coalesce(payload->>'privateKey','') !~ '^[a-zA-Z0-9_-]{43}$' then
         raise exception 'Invalid VAPID keys';
      end if;
      sid:=vault.create_secret(payload->>'privateKey','anime_episode_vapid');
      insert into episode_push.config(public_key,secret_id) values(payload->>'publicKey',sid);
    end if;
    return 'true'::jsonb;
  elsif op='ack' then
    update episode_push.devices set delivered=greatest(delivered,(payload->>'cursor')::bigint)
      where id=(payload->>'id')::uuid;
    return 'true'::jsonb;
  elsif op='expired' then
    delete from episode_push.devices where id=(payload->>'id')::uuid;
    return 'true'::jsonb;
  elsif op <> 'pending' or op is null then raise exception 'Unknown operation';
  end if;
  insert into episode_push.events(anime_id,episode,added_at)
    select e.anime_id,e.number,e.added_at from public.episodes e
    where e.added_at is not null and e.number ~ '^[0-9]+(\.[0-9]+)?$'
      and exists(select 1 from jsonb_array_elements(e.links) l
        where l->>'type'='github-video' and l->>'url' like 'https://github.com/%'
        and l->>'releaseMissing' is distinct from 'true')
    order by e.added_order on conflict(anime_id,episode) do nothing;
  select jsonb_agg(jsonb_build_object('id',d.id,'endpoint',d.endpoint,
    'keys',jsonb_build_object('auth',d.auth,'p256dh',d.p256dh),'events',q.items))
    into result from episode_push.devices d cross join lateral (
      select jsonb_agg(x order by x.id desc) items from (
        select ev.id,ev.anime_id,ev.episode,left(a.title,120) title
        from episode_push.events ev join public.animes a on a.id=ev.anime_id
        join public.episodes e on e.anime_id=ev.anime_id and e.number=ev.episode
        where ev.id>d.delivered and ev.added_at>d.joined
          and exists(select 1 from jsonb_array_elements(e.links) l where l->>'type'='github-video'
            and l->>'releaseMissing' is distinct from 'true')
        order by ev.id desc limit 100
      ) x
    ) q where q.items is not null;
  if result is null then return '{"devices":[]}'::jsonb; end if;
  return (select jsonb_build_object('devices',result,'publicKey',c.public_key,'privateKey',s.decrypted_secret)
    from episode_push.config c join vault.decrypted_secrets s on s.id=c.secret_id);
end;
$$;
revoke all on function public.episode_push_worker(text,jsonb) from public,anon,authenticated;
grant execute on function public.episode_push_worker(text,jsonb) to service_role;
revoke all on function public.episode_push_key(),public.episode_push_register(jsonb,boolean) from public;
grant execute on function public.episode_push_key(),public.episode_push_register(jsonb,boolean) to anon,authenticated,service_role;
