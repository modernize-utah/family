-- Pending connection parties can read the other family name, and a partner or
-- child can leave a previous household when joining or starting their own.

CREATE OR REPLACE FUNCTION app_family_visible_to_viewer(fid TEXT) RETURNS BOOLEAN AS $$
  SELECT fid IS NOT NULL AND (
    fid = app_user_family_id()
    OR app_family_connected_to_viewer(fid)
    OR EXISTS (
      SELECT 1
      FROM "family_connections" fc
      WHERE (fc."from_family_id" = fid OR fc."to_family_id" = fid)
        AND (
          app_user_in_family(fc."from_family_id")
          OR app_user_in_family(fc."to_family_id")
        )
    )
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

DROP POLICY IF EXISTS "families_visible" ON "families";
CREATE POLICY "families_visible" ON "families"
  FOR SELECT
  USING (
    "id" = app_current_family_id()
    OR app_user_in_family("id")
    OR "created_by_user_id" = app_current_user_id()
    OR app_family_visible_to_viewer("id")
  );

CREATE OR REPLACE FUNCTION app_leave_household(pid TEXT, fid TEXT) RETURNS BOOLEAN AS $$
DECLARE
  actor_person TEXT := app_user_person_id();
  actor_family TEXT := app_user_family_id();
  target_kinship TEXT;
  target_role TEXT;
  member_count INTEGER;
BEGIN
  IF pid IS NULL OR fid IS NULL OR actor_person IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT fm."kinship", fm."access_role"
    INTO target_kinship, target_role
  FROM "family_memberships" fm
  WHERE fm."person_id" = pid
    AND fm."family_id" = fid;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  SELECT COUNT(*)::INTEGER INTO member_count
  FROM "family_memberships" fm
  WHERE fm."family_id" = fid;

  IF pid = actor_person AND actor_family = fid THEN
    NULL;
  ELSIF actor_family IS NOT NULL
    AND actor_family <> fid
    AND EXISTS (
      SELECT 1
      FROM "family_memberships" actor_fm
      WHERE actor_fm."family_id" = actor_family
        AND actor_fm."person_id" = actor_person
        AND actor_fm."access_role" IN ('owner', 'editor')
        AND actor_fm."kinship" NOT IN ('child', 'son', 'daughter')
    )
    AND (
      target_kinship IN ('child', 'son', 'daughter')
      OR (target_role = 'owner' AND member_count = 1)
    )
  THEN
    NULL;
  ELSE
    RETURN FALSE;
  END IF;

  DELETE FROM "conversation_members"
  WHERE "family_id" = fid
    AND "person_id" = pid;

  UPDATE "family_invites"
  SET "status" = 'revoked',
      "updated_at" = NOW()
  WHERE "family_id" = fid
    AND "person_id" = pid
    AND "status" = 'pending';

  DELETE FROM "family_memberships"
  WHERE "family_id" = fid
    AND "person_id" = pid;

  RETURN TRUE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT EXECUTE ON FUNCTION app_family_visible_to_viewer(TEXT) TO app_rls;
    GRANT EXECUTE ON FUNCTION app_leave_household(TEXT, TEXT) TO app_rls;
  END IF;
END
$$;
