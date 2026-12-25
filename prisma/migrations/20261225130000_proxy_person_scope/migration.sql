-- Parents and guardians can act as a child. When app.person_id is set,
-- family and chat visibility follow that person instead of the signed-in user.

CREATE OR REPLACE FUNCTION app_current_person_id() RETURNS TEXT AS $$
  SELECT NULLIF(current_setting('app.person_id', true), '');
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_user_person_id() RETURNS TEXT AS $$
  SELECT COALESCE(
    app_current_person_id(),
    (SELECT "id" FROM "persons" WHERE "user_id" = app_current_user_id() LIMIT 1)
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_user_in_family(fid TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "family_memberships" fm
    JOIN "persons" p ON p."id" = fm."person_id"
    WHERE fm."family_id" = fid
      AND (
        (app_current_person_id() IS NOT NULL AND fm."person_id" = app_current_person_id())
        OR (app_current_person_id() IS NULL AND p."user_id" = app_current_user_id())
      )
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_user_in_conversation(cid TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "conversation_members" cm
    JOIN "persons" p ON p."id" = cm."person_id"
    WHERE cm."conversation_id" = cid
      AND (
        (app_current_person_id() IS NOT NULL AND cm."person_id" = app_current_person_id())
        OR (app_current_person_id() IS NULL AND p."user_id" = app_current_user_id())
      )
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT EXECUTE ON FUNCTION app_current_person_id() TO app_rls;
    GRANT EXECUTE ON FUNCTION app_user_person_id() TO app_rls;
    GRANT EXECUTE ON FUNCTION app_user_in_family(TEXT) TO app_rls;
    GRANT EXECUTE ON FUNCTION app_user_in_conversation(TEXT) TO app_rls;
  END IF;
END
$$;
