-- One immediate family per person, plus family-to-family extensions.

CREATE TABLE "family_connections" (
  "id" TEXT NOT NULL,
  "from_family_id" TEXT NOT NULL,
  "to_family_id" TEXT NOT NULL,
  "relationship" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "invited_by_user_id" TEXT,
  "invited_by_person_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "family_connections_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "family_connections_from_family_id_to_family_id_key"
  ON "family_connections"("from_family_id", "to_family_id");
CREATE UNIQUE INDEX "family_connections_pair_key"
  ON "family_connections"(LEAST("from_family_id", "to_family_id"), GREATEST("from_family_id", "to_family_id"));
CREATE INDEX "family_connections_from_family_id_idx" ON "family_connections"("from_family_id");
CREATE INDEX "family_connections_to_family_id_idx" ON "family_connections"("to_family_id");
CREATE INDEX "family_connections_status_idx" ON "family_connections"("status");
ALTER TABLE "family_connections"
  ADD CONSTRAINT "family_connections_from_family_id_fkey"
  FOREIGN KEY ("from_family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "family_connections"
  ADD CONSTRAINT "family_connections_to_family_id_fkey"
  FOREIGN KEY ("to_family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "family_connection_invites" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "relationship" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "invited_by_user_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "family_connection_invites_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "family_connection_invites_family_id_idx" ON "family_connection_invites"("family_id");
CREATE INDEX "family_connection_invites_email_status_idx" ON "family_connection_invites"("email", "status");
ALTER TABLE "family_connection_invites"
  ADD CONSTRAINT "family_connection_invites_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TEMP TABLE kept_memberships AS
SELECT DISTINCT ON ("person_id")
  "id",
  "person_id",
  "family_id",
  "kinship"
FROM "family_memberships"
ORDER BY "person_id", "default" DESC, "created_at" ASC;

INSERT INTO "family_connections" (
  "id",
  "from_family_id",
  "to_family_id",
  "relationship",
  "status",
  "updated_at"
)
SELECT
  'fcon_' || substr(md5(kept."family_id" || ':' || dropped."family_id"), 1, 24),
  kept."family_id",
  dropped."family_id",
  CASE
    WHEN kept."kinship" IN ('child', 'son', 'daughter')
      AND dropped."kinship" IN ('mother', 'father', 'parent', 'guardian', 'step_parent')
      THEN 'parents'
    WHEN kept."kinship" IN ('mother', 'father', 'parent', 'guardian', 'step_parent')
      AND dropped."kinship" IN ('child', 'son', 'daughter')
      THEN 'children'
    WHEN kept."kinship" IN ('child', 'son', 'daughter')
      THEN 'parents'
    WHEN dropped."kinship" IN ('child', 'son', 'daughter')
      THEN 'children'
    ELSE 'other'
  END,
  'accepted',
  NOW()
FROM "family_memberships" dropped
JOIN kept_memberships kept ON kept."person_id" = dropped."person_id"
WHERE dropped."id" <> kept."id"
  AND kept."family_id" <> dropped."family_id"
ON CONFLICT DO NOTHING;

DELETE FROM "family_memberships" membership
WHERE NOT EXISTS (
  SELECT 1 FROM kept_memberships kept WHERE kept."id" = membership."id"
);

DROP TABLE kept_memberships;

DROP INDEX IF EXISTS "family_memberships_person_id_idx";
CREATE UNIQUE INDEX "family_memberships_person_id_key" ON "family_memberships"("person_id");

CREATE OR REPLACE FUNCTION app_user_family_id() RETURNS TEXT AS $$
  SELECT fm."family_id"
  FROM "family_memberships" fm
  WHERE fm."person_id" = app_user_person_id()
  LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_user_in_family(fid TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "family_memberships" fm
    WHERE fm."family_id" = fid
      AND fm."person_id" = app_user_person_id()
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_family_connected_to_viewer(fid TEXT) RETURNS BOOLEAN AS $$
  WITH RECURSIVE graph AS (
    SELECT app_user_family_id() AS family_id
    UNION
    SELECT CASE
      WHEN fc."from_family_id" = g.family_id THEN fc."to_family_id"
      ELSE fc."from_family_id"
    END
    FROM graph g
    JOIN "family_connections" fc
      ON fc."status" = 'accepted'
     AND (fc."from_family_id" = g.family_id OR fc."to_family_id" = g.family_id)
  )
  SELECT fid IS NOT NULL AND EXISTS (SELECT 1 FROM graph WHERE family_id = fid);
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_person_linked_to_viewer(pid TEXT) RETURNS BOOLEAN AS $$
  SELECT pid = app_user_person_id()
    OR EXISTS (
      SELECT 1
      FROM "family_memberships" fm
      WHERE fm."person_id" = pid
        AND app_family_connected_to_viewer(fm."family_id")
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_family_preview_by_slug(s TEXT)
RETURNS TABLE(id TEXT, name TEXT, slug TEXT) AS $$
  SELECT f."id", f."name", f."slug"
  FROM "families" f
  WHERE f."slug" = s
  LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_family_id_for_person(pid TEXT) RETURNS TEXT AS $$
  SELECT fm."family_id"
  FROM "family_memberships" fm
  WHERE fm."person_id" = pid
  LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_membership_for_person(pid TEXT)
RETURNS TABLE(family_id TEXT, kinship TEXT, access_role TEXT) AS $$
  SELECT fm."family_id", fm."kinship", fm."access_role"
  FROM "family_memberships" fm
  WHERE fm."person_id" = pid
  LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_family_member_count(fid TEXT) RETURNS INTEGER AS $$
  SELECT COUNT(*)::INTEGER
  FROM "family_memberships" fm
  WHERE fm."family_id" = fid;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

DROP POLICY IF EXISTS "families_visible" ON "families";
CREATE POLICY "families_visible" ON "families"
  FOR SELECT
  USING (
    "id" = app_current_family_id()
    OR app_user_in_family("id")
    OR "created_by_user_id" = app_current_user_id()
    OR app_family_connected_to_viewer("id")
  );

DROP POLICY IF EXISTS "family_memberships_visible" ON "family_memberships";
CREATE POLICY "family_memberships_visible" ON "family_memberships"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
    OR "person_id" = app_user_person_id()
    OR app_family_connected_to_viewer("family_id")
  );

DROP POLICY IF EXISTS "persons_visible" ON "persons";
CREATE POLICY "persons_visible" ON "persons"
  FOR SELECT
  USING (
    "user_id" = app_current_user_id()
    OR "email" = app_lookup_email()
    OR "created_by_user_id" = app_current_user_id()
    OR EXISTS (
      SELECT 1 FROM "family_memberships" fm
      WHERE fm."person_id" = "persons"."id"
        AND (
          fm."family_id" = app_current_family_id()
          OR app_user_in_family(fm."family_id")
          OR app_family_connected_to_viewer(fm."family_id")
        )
    )
  );

ALTER TABLE "family_connections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "family_connections" FORCE ROW LEVEL SECURITY;
ALTER TABLE "family_connection_invites" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "family_connection_invites" FORCE ROW LEVEL SECURITY;

CREATE POLICY "family_connections_select" ON "family_connections"
  FOR SELECT
  USING (
    app_user_in_family("from_family_id")
    OR app_user_in_family("to_family_id")
    OR app_family_connected_to_viewer("from_family_id")
    OR app_family_connected_to_viewer("to_family_id")
  );

CREATE POLICY "family_connections_insert" ON "family_connections"
  FOR INSERT
  WITH CHECK (
    app_user_in_family("from_family_id")
    OR app_user_in_family("to_family_id")
  );

CREATE POLICY "family_connections_update" ON "family_connections"
  FOR UPDATE
  USING (
    app_user_in_family("from_family_id")
    OR app_user_in_family("to_family_id")
  )
  WITH CHECK (
    app_user_in_family("from_family_id")
    OR app_user_in_family("to_family_id")
  );

CREATE POLICY "family_connections_delete" ON "family_connections"
  FOR DELETE
  USING (
    app_user_in_family("from_family_id")
    OR app_user_in_family("to_family_id")
  );

CREATE POLICY "family_connection_invites_select" ON "family_connection_invites"
  FOR SELECT
  USING (
    app_user_in_family("family_id")
    OR "email" = app_lookup_email()
  );

CREATE POLICY "family_connection_invites_write" ON "family_connection_invites"
  FOR ALL
  USING (
    app_user_in_family("family_id")
    OR "email" = app_lookup_email()
  )
  WITH CHECK (
    app_user_in_family("family_id")
    OR "email" = app_lookup_email()
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "family_connections" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "family_connection_invites" TO app_rls;
    GRANT EXECUTE ON FUNCTION app_user_family_id() TO app_rls;
    GRANT EXECUTE ON FUNCTION app_family_connected_to_viewer(TEXT) TO app_rls;
    GRANT EXECUTE ON FUNCTION app_family_preview_by_slug(TEXT) TO app_rls;
    GRANT EXECUTE ON FUNCTION app_family_id_for_person(TEXT) TO app_rls;
    GRANT EXECUTE ON FUNCTION app_membership_for_person(TEXT) TO app_rls;
    GRANT EXECUTE ON FUNCTION app_family_member_count(TEXT) TO app_rls;
  END IF;
END
$$;
