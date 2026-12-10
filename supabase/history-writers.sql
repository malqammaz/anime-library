-- Optional shared account preparation. Create the user in Supabase Auth first.
create table if not exists catalog_private.history_writers(user_id uuid primary key);
alter table catalog_private.history_writers enable row level security;
revoke all on catalog_private.history_writers from public,anon,authenticated;
-- In SQL Editor run the following separately with your actual Auth user UUID:
-- insert into catalog_private.history_writers(user_id) values ('YOUR-AUTH-USER-UUID') on conflict do nothing;
-- Then apply optional-private-history.sql. Public reads are unchanged.
