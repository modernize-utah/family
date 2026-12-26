-- Profile visibility, custom fields, secret PINs, and access audit.

CREATE OR REPLACE FUNCTION app_public_profile_slug() RETURNS TEXT AS $$
  SELECT NULLIF(current_setting('app.public_profile_slug', true), '');
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_person_linked_to_viewer(pid TEXT) RETURNS BOOLEAN AS $$
  WITH RECURSIVE graph AS (
    SELECT fm."family_id", fm."person_id"
    FROM "family_memberships" fm
    WHERE fm."person_id" = app_user_person_id()
    UNION
    SELECT next_fm."family_id", next_fm."person_id"
    FROM graph g
    JOIN "family_memberships" shared ON shared."family_id" = g."family_id"
    JOIN "family_memberships" next_fm ON next_fm."person_id" = shared."person_id"
  )
  SELECT EXISTS (SELECT 1 FROM graph WHERE "person_id" = pid);
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE TABLE "person_field_visibilities" (
  "id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "field_key" TEXT NOT NULL,
  "visibility" TEXT NOT NULL DEFAULT 'immediate',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "person_field_visibilities_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "person_field_visibilities_person_id_field_key_key"
  ON "person_field_visibilities"("person_id", "field_key");
CREATE INDEX "person_field_visibilities_person_id_idx" ON "person_field_visibilities"("person_id");
ALTER TABLE "person_field_visibilities"
  ADD CONSTRAINT "person_field_visibilities_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "custom_field_templates" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "created_by_person_id" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "value_kind" TEXT NOT NULL DEFAULT 'short',
  "visibility" TEXT NOT NULL DEFAULT 'immediate',
  "secret" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "custom_field_templates_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "custom_field_templates_family_id_idx" ON "custom_field_templates"("family_id");
ALTER TABLE "custom_field_templates"
  ADD CONSTRAINT "custom_field_templates_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "custom_fields" (
  "id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "template_id" TEXT,
  "label" TEXT NOT NULL,
  "value_kind" TEXT NOT NULL DEFAULT 'short',
  "visibility" TEXT NOT NULL DEFAULT 'immediate',
  "secret" BOOLEAN NOT NULL DEFAULT false,
  "value_text" TEXT NOT NULL DEFAULT '',
  "value_cipher" TEXT NOT NULL DEFAULT '',
  "token_nonce" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "custom_fields_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "custom_fields_person_id_template_id_key" ON "custom_fields"("person_id", "template_id");
CREATE INDEX "custom_fields_person_id_idx" ON "custom_fields"("person_id");
CREATE INDEX "custom_fields_template_id_idx" ON "custom_fields"("template_id");
ALTER TABLE "custom_fields"
  ADD CONSTRAINT "custom_fields_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "custom_fields"
  ADD CONSTRAINT "custom_fields_template_id_fkey"
  FOREIGN KEY ("template_id") REFERENCES "custom_field_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "person_secret_pins" (
  "id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "pin_hash" TEXT NOT NULL,
  "failed_attempts" INTEGER NOT NULL DEFAULT 0,
  "locked_until" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "person_secret_pins_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "person_secret_pins_person_id_key" ON "person_secret_pins"("person_id");
ALTER TABLE "person_secret_pins"
  ADD CONSTRAINT "person_secret_pins_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "secret_access_events" (
  "id" TEXT NOT NULL,
  "field_id" TEXT NOT NULL,
  "owner_person_id" TEXT NOT NULL,
  "viewer_person_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "secret_access_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "secret_access_events_owner_person_id_created_at_idx"
  ON "secret_access_events"("owner_person_id", "created_at");
CREATE INDEX "secret_access_events_field_id_idx" ON "secret_access_events"("field_id");
ALTER TABLE "secret_access_events"
  ADD CONSTRAINT "secret_access_events_field_id_fkey"
  FOREIGN KEY ("field_id") REFERENCES "custom_fields"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "secret_access_events"
  ADD CONSTRAINT "secret_access_events_owner_person_id_fkey"
  FOREIGN KEY ("owner_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "secret_access_events"
  ADD CONSTRAINT "secret_access_events_viewer_person_id_fkey"
  FOREIGN KEY ("viewer_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "person_field_visibilities" ("id", "person_id", "field_key", "visibility", "created_at", "updated_at")
SELECT
  'pfv_' || substr(md5(p."id" || ':' || keys.field_key), 1, 24),
  p."id",
  keys.field_key,
  CASE WHEN keys.field_key = 'displayName' THEN 'public' ELSE 'immediate' END,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "persons" p
CROSS JOIN (
  VALUES
    ('givenName'),
    ('middleName'),
    ('familyName'),
    ('preferredName'),
    ('displayName'),
    ('bio'),
    ('birthDate'),
    ('sex'),
    ('phone'),
    ('altEmail'),
    ('email'),
    ('image'),
    ('username'),
    ('families'),
    ('relationships')
) AS keys(field_key);

ALTER TABLE "person_field_visibilities" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "person_field_visibilities" FORCE ROW LEVEL SECURITY;
ALTER TABLE "custom_field_templates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "custom_field_templates" FORCE ROW LEVEL SECURITY;
ALTER TABLE "custom_fields" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "custom_fields" FORCE ROW LEVEL SECURITY;
ALTER TABLE "person_secret_pins" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "person_secret_pins" FORCE ROW LEVEL SECURITY;
ALTER TABLE "secret_access_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "secret_access_events" FORCE ROW LEVEL SECURITY;

CREATE POLICY "persons_public_profile" ON "persons"
  FOR SELECT
  USING ("slug" = app_public_profile_slug());

CREATE POLICY "persons_linked_family" ON "persons"
  FOR SELECT
  USING (app_person_linked_to_viewer("id"));

CREATE POLICY "family_memberships_linked" ON "family_memberships"
  FOR SELECT
  USING (app_person_linked_to_viewer("person_id"));

CREATE POLICY "families_linked" ON "families"
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM "family_memberships" fm
      WHERE fm."family_id" = "families"."id"
        AND app_person_linked_to_viewer(fm."person_id")
    )
  );

CREATE POLICY "relationships_linked" ON "relationships"
  FOR SELECT
  USING (
    app_person_linked_to_viewer("from_person_id")
    OR app_person_linked_to_viewer("to_person_id")
  );

CREATE POLICY "person_field_visibilities_select" ON "person_field_visibilities"
  FOR SELECT
  USING (
    "person_id" = app_user_person_id()
    OR EXISTS (
      SELECT 1 FROM "persons" p
      WHERE p."id" = "person_field_visibilities"."person_id"
        AND p."slug" = app_public_profile_slug()
    )
    OR app_person_linked_to_viewer("person_id")
  );

CREATE POLICY "person_field_visibilities_write" ON "person_field_visibilities"
  FOR ALL
  USING (
    "person_id" = app_user_person_id()
    OR app_person_linked_to_viewer("person_id")
  )
  WITH CHECK (
    "person_id" = app_user_person_id()
    OR app_person_linked_to_viewer("person_id")
  );

CREATE POLICY "custom_fields_select" ON "custom_fields"
  FOR SELECT
  USING (
    "person_id" = app_user_person_id()
    OR (
      "visibility" = 'public'
      AND "secret" = false
      AND EXISTS (
        SELECT 1 FROM "persons" p
        WHERE p."id" = "custom_fields"."person_id"
          AND p."slug" = app_public_profile_slug()
      )
    )
    OR app_person_linked_to_viewer("person_id")
  );

CREATE POLICY "custom_fields_write" ON "custom_fields"
  FOR ALL
  USING (
    "person_id" = app_user_person_id()
    OR EXISTS (
      SELECT 1 FROM "family_memberships" fm
      WHERE fm."person_id" = "custom_fields"."person_id"
        AND app_user_in_family(fm."family_id")
    )
  )
  WITH CHECK (
    "person_id" = app_user_person_id()
    OR EXISTS (
      SELECT 1 FROM "family_memberships" fm
      WHERE fm."person_id" = "custom_fields"."person_id"
        AND app_user_in_family(fm."family_id")
    )
  );

CREATE POLICY "custom_field_templates_select" ON "custom_field_templates"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "custom_field_templates_write" ON "custom_field_templates"
  FOR ALL
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  )
  WITH CHECK (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "person_secret_pins_own" ON "person_secret_pins"
  FOR ALL
  USING ("person_id" = app_user_person_id())
  WITH CHECK ("person_id" = app_user_person_id());

CREATE POLICY "secret_access_events_select" ON "secret_access_events"
  FOR SELECT
  USING (
    "owner_person_id" = app_user_person_id()
    OR "viewer_person_id" = app_user_person_id()
  );

CREATE POLICY "secret_access_events_insert" ON "secret_access_events"
  FOR INSERT
  WITH CHECK ("viewer_person_id" = app_user_person_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "person_field_visibilities" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "custom_field_templates" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "custom_fields" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "person_secret_pins" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "secret_access_events" TO app_rls;
    GRANT EXECUTE ON FUNCTION app_public_profile_slug() TO app_rls;
    GRANT EXECUTE ON FUNCTION app_person_linked_to_viewer(TEXT) TO app_rls;
  END IF;
END
$$;
