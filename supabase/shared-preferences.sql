begin;
create schema if not exists catalog_private;
create table if not exists catalog_private.library_preferences (
  singleton boolean primary key default true check (singleton),
  settings jsonb not null default '{"autoAdvance":true,"countdown":10,"volume":1,"muted":false,"speed":1,"layout":"list","favorites":[],"dismissed":[],"segments":{}}'::jsonb
);
insert into catalog_private.library_preferences(singleton) values(true) on conflict do nothing;
alter table catalog_private.library_preferences enable row level security;
revoke all on catalog_private.library_preferences from public,anon,authenticated;

create or replace function public.public_library_preferences(change jsonb default null)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare settings_value jsonb; field text; item_key text; val jsonb; segment jsonb; entries jsonb;
begin
  if change is null then
    return (select settings from catalog_private.library_preferences where singleton);
  end if;
  if jsonb_typeof(change) is distinct from 'object' or octet_length(change::text)>16384 then raise invalid_parameter_value; end if;
  field:=change->>'field'; item_key:=change->>'key'; val:=change->'value';
  if field is null or val is null then raise invalid_parameter_value; end if;
  select settings into settings_value from catalog_private.library_preferences where singleton for update;
  if field in ('favorites','dismissed') then
    if item_key is null or octet_length(item_key) not between 1 and 1024 or jsonb_typeof(val) is distinct from 'boolean' then raise invalid_parameter_value; end if;
    entries:=coalesce(settings_value->field,'[]'::jsonb);
    if val='true'::jsonb and not (entries ? item_key) then entries:=entries||jsonb_build_array(item_key);
    elsif val='false'::jsonb then entries:=entries-item_key; end if;
    if jsonb_array_length(entries)>10000 then raise invalid_parameter_value; end if;
    settings_value:=jsonb_set(settings_value,array[field],entries);
  elsif field='segments' then
    if item_key is null or octet_length(item_key) not between 1 and 1024 then raise invalid_parameter_value; end if;
    if val='null'::jsonb then
      settings_value:=jsonb_set(settings_value,array[field],(settings_value->field)-item_key);
    else
      if jsonb_typeof(val) is distinct from 'array' or jsonb_array_length(val)>2 then raise invalid_parameter_value; end if;
      for segment in select value from jsonb_array_elements(val) loop
        if segment->>'kind' is null or segment->>'kind' not in ('intro','outro') or jsonb_typeof(segment->'start') is distinct from 'number' or jsonb_typeof(segment->'end') is distinct from 'number' then raise invalid_parameter_value; end if;
        if (segment->>'start')::numeric<0 or (segment->>'end')::numeric<=(segment->>'start')::numeric or (segment->>'end')::numeric>86400 then raise invalid_parameter_value; end if;
      end loop;
      settings_value:=jsonb_set(settings_value,array[field,item_key],val,true);
    end if;
  else
    if field in ('autoAdvance','muted') then
      if jsonb_typeof(val) is distinct from 'boolean' then raise invalid_parameter_value; end if;
    elsif field='countdown' then
      if jsonb_typeof(val) is distinct from 'number' or (val::text)::numeric not between 5 and 30 or trunc((val::text)::numeric)<>(val::text)::numeric then raise invalid_parameter_value; end if;
    elsif field='volume' then
      if jsonb_typeof(val) is distinct from 'number' or (val::text)::numeric not between 0 and 1 then raise invalid_parameter_value; end if;
    elsif field='speed' then
      if val not in ('0.75'::jsonb,'1'::jsonb,'1.25'::jsonb,'1.5'::jsonb,'2'::jsonb) then raise invalid_parameter_value; end if;
    elsif field='layout' then
      if val not in ('"list"'::jsonb,'"grid"'::jsonb) then raise invalid_parameter_value; end if;
    else raise invalid_parameter_value;
    end if;
    settings_value:=jsonb_set(settings_value,array[field],val);
  end if;
  if octet_length(settings_value::text)>1048576 then raise invalid_parameter_value; end if;
  update catalog_private.library_preferences set settings=settings_value where singleton;
  return settings_value;
end;
$$;
revoke all on function public.public_library_preferences(jsonb) from public;
grant execute on function public.public_library_preferences(jsonb) to anon,authenticated;
commit;
