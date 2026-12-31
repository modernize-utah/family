-- Mirrors PARENT_KINSHIPS in src/server/family/constants.ts. Households now use
-- 'other' for the owner who creates a family and 'spouse' or 'partner' for the
-- other adult, so those owners and editors manage their children's profile fields.

CREATE OR REPLACE FUNCTION app_parent_of_child(child_id TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "family_memberships" parent_fm
    JOIN "family_memberships" child_fm
      ON child_fm."family_id" = parent_fm."family_id"
    WHERE parent_fm."person_id" = app_user_person_id()
      AND child_fm."person_id" = child_id
      AND parent_fm."kinship" IN ('mother', 'father', 'parent', 'guardian', 'step_parent', 'spouse', 'partner', 'other')
      AND parent_fm."access_role" IN ('owner', 'editor')
      AND child_fm."kinship" IN ('child', 'son', 'daughter')
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_parent_editor_in_family(fid TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "family_memberships" fm
    WHERE fm."family_id" = fid
      AND fm."person_id" = app_user_person_id()
      AND fm."kinship" IN ('mother', 'father', 'parent', 'guardian', 'step_parent', 'spouse', 'partner', 'other')
      AND fm."access_role" IN ('owner', 'editor')
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;
