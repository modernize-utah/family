-- Birth dates can be a year, a year and month, a full date, or a month and day.

ALTER TABLE "profiles" ALTER COLUMN "birth_date" TYPE TEXT USING to_char("birth_date", 'YYYY-MM-DD');
ALTER TABLE "persons" ALTER COLUMN "birth_date" TYPE TEXT USING to_char("birth_date", 'YYYY-MM-DD');

CREATE OR REPLACE FUNCTION app_birth_under_18(born TEXT) RETURNS BOOLEAN AS $$
  SELECT CASE
    WHEN born IS NULL OR born = '' THEN FALSE
    WHEN born ~ '^\d{4}-\d{2}-\d{2}$' THEN born::date > (CURRENT_DATE - INTERVAL '18 years')
    WHEN born ~ '^\d{4}-\d{2}$' THEN ((born || '-01')::date + INTERVAL '1 month' - INTERVAL '1 day')::date > (CURRENT_DATE - INTERVAL '18 years')
    WHEN born ~ '^\d{4}$' THEN born::int >= EXTRACT(YEAR FROM (CURRENT_DATE - INTERVAL '18 years'))::int
    ELSE FALSE
  END;
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_info_is_child(pid TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM "persons" p
    LEFT JOIN "family_memberships" fm ON fm."person_id" = p."id"
    WHERE p."id" = pid
      AND (
        fm."kinship" IN ('child', 'son', 'daughter')
        OR COALESCE(p."username", '') <> ''
        OR app_birth_under_18(p."birth_date")
      )
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_ai_guardian_of(child_id TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "family_memberships" parent_fm
    JOIN "family_memberships" child_fm ON child_fm."family_id" = parent_fm."family_id"
    JOIN "persons" parent_p ON parent_p."id" = parent_fm."person_id"
    JOIN "persons" child_p ON child_p."id" = child_fm."person_id"
    WHERE parent_fm."person_id" = app_user_person_id()
      AND child_fm."person_id" = child_id
      AND child_fm."person_id" <> parent_fm."person_id"
      AND parent_fm."kinship" IN ('mother', 'father', 'parent', 'guardian', 'step_parent')
      AND parent_fm."access_role" IN ('owner', 'editor')
      AND parent_p."username" IS NULL
      AND (
        child_fm."kinship" IN ('child', 'son', 'daughter')
        OR child_p."username" IS NOT NULL
        OR app_birth_under_18(child_p."birth_date")
      )
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT EXECUTE ON FUNCTION app_birth_under_18(TEXT) TO app_rls;
  END IF;
END $$;
