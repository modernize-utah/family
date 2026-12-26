-- Family members can copy an empty custom field onto people they share a family with.
-- Linked viewers and public profiles can read biography fields from profiles.

CREATE OR REPLACE FUNCTION app_can_copy_field_to(target_id TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "family_memberships" viewer
    JOIN "family_memberships" target
      ON target."family_id" = viewer."family_id"
    WHERE viewer."person_id" = app_user_person_id()
      AND target."person_id" = target_id
      AND viewer."kinship" NOT IN ('child', 'son', 'daughter')
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE POLICY "custom_fields_copy_insert" ON "custom_fields"
  FOR INSERT
  WITH CHECK (
    "template_id" IS NULL
    AND "value_text" = ''
    AND "value_cipher" = ''
    AND app_can_copy_field_to("person_id")
  );

CREATE POLICY "profiles_linked_select" ON "profiles"
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM "persons" p
      WHERE p."user_id" = "profiles"."user_id"
        AND (
          p."id" = app_user_person_id()
          OR app_person_linked_to_viewer(p."id")
        )
    )
  );

CREATE POLICY "profiles_public_select" ON "profiles"
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM "persons" p
      WHERE p."user_id" = "profiles"."user_id"
        AND p."slug" = app_public_profile_slug()
    )
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT EXECUTE ON FUNCTION app_can_copy_field_to(TEXT) TO app_rls;
  END IF;
END
$$;
