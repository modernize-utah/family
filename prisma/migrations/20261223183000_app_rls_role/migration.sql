-- Superusers bypass row level security even when FORCE is set.
-- When the database allows it, scoped queries run as app_rls.
-- Restricted hosts such as Prisma Postgres cannot create roles; those
-- connections already keep rolbypassrls off, so FORCE RLS still applies.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    BEGIN
      CREATE ROLE app_rls NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
    EXCEPTION
      WHEN insufficient_privilege THEN
        RAISE NOTICE 'Skipping app_rls role creation';
    END;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    EXECUTE 'GRANT app_rls TO CURRENT_USER';
    GRANT USAGE ON SCHEMA public TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_rls;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_rls;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO app_rls;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_rls;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT USAGE, SELECT ON SEQUENCES TO app_rls;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT EXECUTE ON FUNCTIONS TO app_rls;
  END IF;
END
$$;
