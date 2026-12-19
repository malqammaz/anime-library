-- Optional manual cleanup only after deployment and verification.
begin;
lock table public.animes in access exclusive mode;
do $$
begin
  if exists (select from public.animes where nullif(trim(source_url), '') is not null
    and source_urls->>'yalanime' is distinct from source_url) then
    raise exception 'Review legacy URLs that differ from the migrated configuration first';
  end if;
  if exists (select from pg_proc where proname in ('read_relational_catalog','replace_relational_catalog')
    and prosrc ~ '\msource_url\M') then raise exception 'Upgrade catalog functions first'; end if;
end $$;
alter table public.animes drop column source_url restrict;
commit;
