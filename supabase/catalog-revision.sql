-- Optional performance migration: one small read instead of the full document when unchanged.
BEGIN;
CREATE OR REPLACE FUNCTION public.read_catalog_revision()
RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT revision FROM catalog_private.relational_catalog_state WHERE id AND initialized; $$;
REVOKE ALL ON FUNCTION public.read_catalog_revision() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.read_catalog_revision() TO anon, authenticated, service_role;
COMMIT;
