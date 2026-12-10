\set ON_ERROR_STOP on
\ir ../supabase/shared-preferences.sql
set role anon;
do $$
declare s jsonb;
begin
  s:=public.public_library_preferences();
  if s->>'countdown'<>'10' then raise exception 'Default mismatch'; end if;
  perform public.public_library_preferences('{"field":"favorites","key":"id:1","value":true}');
  perform public.public_library_preferences('{"field":"favorites","key":"id:2","value":true}');
  perform public.public_library_preferences('{"field":"countdown","value":15}');
  perform public.public_library_preferences('{"field":"favorites","key":"id:1","value":false}');
  s:=public.public_library_preferences();
  if s->'favorites' is distinct from '["id:2"]'::jsonb or s->>'countdown'<>'15' then raise exception 'Concurrent field preservation failed'; end if;
  perform public.public_library_preferences('{"field":"segments","key":"episode","value":[{"kind":"intro","start":10,"end":60}]}');
  if not (public.public_library_preferences()->'segments' ? 'episode') then raise exception 'Segment not saved'; end if;
  perform public.public_library_preferences('{"field":"segments","key":"episode","value":null}');
  if public.public_library_preferences()->'segments' ? 'episode' then raise exception 'Segment not cleared'; end if;
  begin
    perform public.public_library_preferences('{"field":"volume","value":5}');
    raise exception 'Invalid volume accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    update catalog_private.library_preferences set settings='{}'::jsonb where singleton;
    raise exception 'Direct table access granted';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
