-- Restrict custom-field writes to the owner, or a parent owner/editor managing children.

CREATE OR REPLACE FUNCTION app_parent_of_child(child_id TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "family_memberships" parent_fm
    JOIN "family_memberships" child_fm
      ON child_fm."family_id" = parent_fm."family_id"
    WHERE parent_fm."person_id" = app_user_person_id()
      AND child_fm."person_id" = child_id
      AND parent_fm."kinship" IN ('mother', 'father', 'parent', 'guardian', 'step_parent')
      AND parent_fm."access_role" IN ('owner', 'editor')
      AND child_fm."kinship" IN ('child', 'son', 'daughter')
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_parent_manages_unclaimed_child(child_id TEXT) RETURNS BOOLEAN AS $$
  SELECT app_parent_of_child(child_id)
    AND EXISTS (
      SELECT 1 FROM "persons" p
      WHERE p."id" = child_id
        AND p."user_id" IS NULL
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_parent_editor_in_family(fid TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "family_memberships" fm
    WHERE fm."family_id" = fid
      AND fm."person_id" = app_user_person_id()
      AND fm."kinship" IN ('mother', 'father', 'parent', 'guardian', 'step_parent')
      AND fm."access_role" IN ('owner', 'editor')
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

DROP POLICY IF EXISTS "person_field_visibilities_write" ON "person_field_visibilities";
CREATE POLICY "person_field_visibilities_write" ON "person_field_visibilities"
  FOR ALL
  USING (
    "person_id" = app_user_person_id()
    OR app_parent_manages_unclaimed_child("person_id")
  )
  WITH CHECK (
    "person_id" = app_user_person_id()
    OR app_parent_manages_unclaimed_child("person_id")
  );

DROP POLICY IF EXISTS "custom_fields_write" ON "custom_fields";
CREATE POLICY "custom_fields_insert" ON "custom_fields"
  FOR INSERT
  WITH CHECK (
    "person_id" = app_user_person_id()
    OR app_parent_of_child("person_id")
  );
CREATE POLICY "custom_fields_update" ON "custom_fields"
  FOR UPDATE
  USING (
    "person_id" = app_user_person_id()
    OR app_parent_manages_unclaimed_child("person_id")
    OR ("template_id" IS NOT NULL AND app_parent_of_child("person_id"))
  )
  WITH CHECK (
    "person_id" = app_user_person_id()
    OR app_parent_manages_unclaimed_child("person_id")
    OR ("template_id" IS NOT NULL AND app_parent_of_child("person_id"))
  );
CREATE POLICY "custom_fields_delete" ON "custom_fields"
  FOR DELETE
  USING (
    "person_id" = app_user_person_id()
    OR app_parent_manages_unclaimed_child("person_id")
    OR ("template_id" IS NOT NULL AND app_parent_of_child("person_id"))
  );

DROP POLICY IF EXISTS "custom_field_templates_write" ON "custom_field_templates";
CREATE POLICY "custom_field_templates_write" ON "custom_field_templates"
  FOR ALL
  USING (app_parent_editor_in_family("family_id"))
  WITH CHECK (app_parent_editor_in_family("family_id"));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT EXECUTE ON FUNCTION app_parent_of_child(TEXT) TO app_rls;
    GRANT EXECUTE ON FUNCTION app_parent_manages_unclaimed_child(TEXT) TO app_rls;
    GRANT EXECUTE ON FUNCTION app_parent_editor_in_family(TEXT) TO app_rls;
  END IF;
END
$$;
