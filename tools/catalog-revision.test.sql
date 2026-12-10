\set ON_ERROR_STOP on
\ir ../supabase/catalog-revision.sql
DO $$ BEGIN
 IF public.read_catalog_revision() IS DISTINCT FROM (public.read_relational_catalog()->>'revision')::bigint THEN RAISE EXCEPTION 'Catalog revision mismatch'; END IF;
END $$;
SET ROLE anon;
SELECT public.read_catalog_revision();
RESET ROLE;
