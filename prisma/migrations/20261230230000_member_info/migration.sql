-- Typed, versioned important information for family members.

-- CreateTable
CREATE TABLE "member_info_types" (
    "id" TEXT NOT NULL,
    "family_id" TEXT,
    "key" TEXT NOT NULL,
    "created_by_person_id" TEXT NOT NULL,
    "archived_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "member_info_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_info_type_versions" (
    "id" TEXT NOT NULL,
    "type_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "definition" JSONB NOT NULL,
    "created_by_person_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "member_info_type_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_info_images" (
    "id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "lineage_id" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "member_info_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_info_entries" (
    "id" TEXT NOT NULL,
    "lineage_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "family_id" TEXT,
    "type_key" TEXT NOT NULL,
    "type_version_id" TEXT,
    "schema_version" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "website" TEXT NOT NULL DEFAULT '',
    "contact_name" TEXT NOT NULL DEFAULT '',
    "contact_phone" TEXT NOT NULL DEFAULT '',
    "contact_email" TEXT NOT NULL DEFAULT '',
    "image_id" TEXT,
    "image_secure" BOOLEAN NOT NULL DEFAULT false,
    "values" JSONB NOT NULL,
    "secure_values" JSONB NOT NULL,
    "secure_fields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "has_secrets" BOOLEAN NOT NULL DEFAULT false,
    "visibility" TEXT NOT NULL DEFAULT 'immediate',
    "managed_by_family" BOOLEAN NOT NULL DEFAULT false,
    "member_can_edit" BOOLEAN NOT NULL DEFAULT true,
    "created_by_person_id" TEXT NOT NULL,
    "deprecated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "member_info_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_info_shares" (
    "id" TEXT NOT NULL,
    "created_by_person_id" TEXT NOT NULL,
    "family_id" TEXT,
    "label" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "include_secure" BOOLEAN NOT NULL DEFAULT false,
    "code_hash" TEXT NOT NULL DEFAULT '',
    "failed_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "last_viewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "member_info_shares_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_info_share_items" (
    "id" TEXT NOT NULL,
    "share_id" TEXT NOT NULL,
    "lineage_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,

    CONSTRAINT "member_info_share_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_info_access_events" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "owner_person_id" TEXT NOT NULL,
    "viewer_person_id" TEXT,
    "lineage_id" TEXT,
    "share_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "member_info_access_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "member_info_types_family_id_key_key" ON "member_info_types"("family_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "member_info_type_versions_type_id_version_key" ON "member_info_type_versions"("type_id", "version");

-- CreateIndex
CREATE INDEX "member_info_images_person_id_idx" ON "member_info_images"("person_id");

-- CreateIndex
CREATE INDEX "member_info_images_lineage_id_idx" ON "member_info_images"("lineage_id");

-- CreateIndex
CREATE INDEX "member_info_entries_person_id_idx" ON "member_info_entries"("person_id");

-- CreateIndex
CREATE INDEX "member_info_entries_lineage_id_idx" ON "member_info_entries"("lineage_id");

-- CreateIndex
CREATE INDEX "member_info_entries_family_id_idx" ON "member_info_entries"("family_id");

-- CreateIndex
CREATE INDEX "member_info_entries_type_version_id_idx" ON "member_info_entries"("type_version_id");

-- CreateIndex
CREATE INDEX "member_info_entries_image_id_idx" ON "member_info_entries"("image_id");

-- CreateIndex
CREATE UNIQUE INDEX "member_info_shares_token_hash_key" ON "member_info_shares"("token_hash");

-- CreateIndex
CREATE INDEX "member_info_shares_created_by_person_id_idx" ON "member_info_shares"("created_by_person_id");

-- CreateIndex
CREATE INDEX "member_info_shares_family_id_idx" ON "member_info_shares"("family_id");

-- CreateIndex
CREATE INDEX "member_info_share_items_person_id_idx" ON "member_info_share_items"("person_id");

-- CreateIndex
CREATE UNIQUE INDEX "member_info_share_items_share_id_lineage_id_key" ON "member_info_share_items"("share_id", "lineage_id");

-- CreateIndex
CREATE INDEX "member_info_access_events_owner_person_id_created_at_idx" ON "member_info_access_events"("owner_person_id", "created_at");

-- AddForeignKey
ALTER TABLE "member_info_types" ADD CONSTRAINT "member_info_types_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_info_type_versions" ADD CONSTRAINT "member_info_type_versions_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "member_info_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_info_images" ADD CONSTRAINT "member_info_images_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_info_entries" ADD CONSTRAINT "member_info_entries_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_info_entries" ADD CONSTRAINT "member_info_entries_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_info_entries" ADD CONSTRAINT "member_info_entries_type_version_id_fkey" FOREIGN KEY ("type_version_id") REFERENCES "member_info_type_versions"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_info_entries" ADD CONSTRAINT "member_info_entries_image_id_fkey" FOREIGN KEY ("image_id") REFERENCES "member_info_images"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_info_shares" ADD CONSTRAINT "member_info_shares_created_by_person_id_fkey" FOREIGN KEY ("created_by_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_info_shares" ADD CONSTRAINT "member_info_shares_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_info_share_items" ADD CONSTRAINT "member_info_share_items_share_id_fkey" FOREIGN KEY ("share_id") REFERENCES "member_info_shares"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_info_share_items" ADD CONSTRAINT "member_info_share_items_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_info_access_events" ADD CONSTRAINT "member_info_access_events_owner_person_id_fkey" FOREIGN KEY ("owner_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "member_info_entries"
  ADD CONSTRAINT "member_info_entries_visibility_check" CHECK ("visibility" IN ('public', 'immediate', 'extended', 'private')),
  ADD CONSTRAINT "member_info_entries_secret_check" CHECK (NOT ("has_secrets" AND "visibility" = 'public')),
  ADD CONSTRAINT "member_info_entries_version_check" CHECK ("schema_version" >= 1);
CREATE UNIQUE INDEX "member_info_entries_one_active" ON "member_info_entries"("lineage_id") WHERE "deprecated_at" IS NULL;
ALTER TABLE "member_info_shares"
  ADD CONSTRAINT "member_info_shares_code_check" CHECK (NOT "include_secure" OR "code_hash" <> '');
ALTER TABLE "member_info_access_events"
  ADD CONSTRAINT "member_info_access_events_kind_check" CHECK ("kind" IN ('reveal', 'share_view', 'share_reveal'));

CREATE OR REPLACE FUNCTION app_info_is_child(pid TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM "persons" p
    LEFT JOIN "family_memberships" fm ON fm."person_id" = p."id"
    WHERE p."id" = pid
      AND (
        fm."kinship" IN ('child', 'son', 'daughter')
        OR COALESCE(p."username", '') <> ''
        OR p."birth_date" > (CURRENT_DATE - INTERVAL '18 years')
      )
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Mirrors canManageFamilyMembers.
CREATE OR REPLACE FUNCTION app_info_is_manager(pid TEXT, fid TEXT) RETURNS BOOLEAN AS $$
  SELECT fid IS NOT NULL AND EXISTS (
    SELECT 1 FROM "family_memberships" fm
    JOIN "persons" p ON p."id" = fm."person_id"
    WHERE fm."person_id" = pid AND fm."family_id" = fid
      AND fm."access_role" IN ('owner', 'editor')
      AND fm."kinship" NOT IN ('child', 'son', 'daughter')
      AND COALESCE(p."username", '') = ''
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_info_manages(viewer TEXT, subject TEXT, fid TEXT, managed BOOLEAN, creator TEXT) RETURNS BOOLEAN AS $$
  SELECT viewer IS NOT NULL AND viewer <> subject
    AND app_info_is_manager(viewer, app_family_id_for_person(subject))
    AND (
      app_info_is_child(subject)
      OR (managed AND creator = viewer AND fid IS NOT DISTINCT FROM app_family_id_for_person(subject))
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- A lock holds only while someone in the family can still manage the entry.
CREATE OR REPLACE FUNCTION app_info_locked(subject TEXT, fid TEXT, managed BOOLEAN, can_edit BOOLEAN, creator TEXT) RETURNS BOOLEAN AS $$
  SELECT managed AND NOT can_edit AND fid IS NOT NULL
    AND fid IS NOT DISTINCT FROM app_family_id_for_person(subject)
    AND EXISTS (
      SELECT 1 FROM "family_memberships" fm
      WHERE fm."family_id" = fid AND app_info_manages(fm."person_id", subject, fid, managed, creator)
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_info_can_edit(viewer TEXT, subject TEXT, fid TEXT, managed BOOLEAN, can_edit BOOLEAN, creator TEXT) RETURNS BOOLEAN AS $$
  SELECT CASE
    WHEN viewer IS NULL THEN FALSE
    WHEN viewer = subject THEN NOT app_info_locked(subject, fid, managed, can_edit, creator)
    ELSE app_info_manages(viewer, subject, fid, managed, creator)
  END;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_info_emergency_contact(viewer TEXT, fid TEXT) RETURNS BOOLEAN AS $$
  SELECT fid IS NOT NULL AND EXISTS (
    SELECT 1 FROM "extended_family_contacts" c
    WHERE c."family_id" = fid AND c."person_id" = viewer AND c."emergency_priority" <> 'none'
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_info_share_id() RETURNS TEXT AS $$
  SELECT s."id" FROM "member_info_shares" s
  WHERE s."token_hash" = NULLIF(current_setting('app.info_share_hash', true), '')
    AND s."revoked_at" IS NULL
    AND s."expires_at" > (NOW() AT TIME ZONE 'UTC')
  LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_info_can_share(viewer TEXT, subject TEXT, fid TEXT, managed BOOLEAN, can_edit BOOLEAN, creator TEXT) RETURNS BOOLEAN AS $$
  SELECT app_info_can_edit(viewer, subject, fid, managed, can_edit, creator) AND NOT app_info_is_child(viewer);
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_info_lineage_editable(viewer TEXT, lid TEXT, subject TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM "member_info_entries" e
    WHERE e."lineage_id" = lid AND e."person_id" = subject AND e."deprecated_at" IS NULL
      AND app_info_can_edit(viewer, e."person_id", e."family_id", e."managed_by_family", e."member_can_edit", e."created_by_person_id")
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_info_visible(lid TEXT, subject TEXT, fid TEXT, managed BOOLEAN, can_edit BOOLEAN, creator TEXT, vis TEXT, secrets BOOLEAN, retired BOOLEAN) RETURNS BOOLEAN AS $$
DECLARE
  viewer TEXT := app_user_person_id();
  home TEXT;
  share TEXT;
BEGIN
  IF retired THEN
    RETURN viewer IS NOT NULL AND (
      app_info_lineage_editable(viewer, lid, subject)
      OR (NOT EXISTS (SELECT 1 FROM "member_info_entries" e WHERE e."lineage_id" = lid AND e."deprecated_at" IS NULL)
          AND app_info_can_edit(viewer, subject, fid, managed, can_edit, creator))
    );
  END IF;
  IF vis = 'public' AND NOT secrets AND app_public_profile_slug() IS NOT NULL THEN
    RETURN EXISTS (SELECT 1 FROM "persons" p WHERE p."id" = subject AND p."slug" = app_public_profile_slug());
  END IF;
  share := app_info_share_id();
  IF share IS NOT NULL THEN
    RETURN EXISTS (
      SELECT 1 FROM "member_info_shares" s
      JOIN "member_info_share_items" i ON i."share_id" = s."id"
      WHERE s."id" = share AND i."lineage_id" = lid AND i."person_id" = subject
        AND (s."family_id" IS NOT DISTINCT FROM app_family_id_for_person(subject) OR s."created_by_person_id" = subject)
        AND app_info_can_share(s."created_by_person_id", subject, fid, managed, can_edit, creator)
    );
  END IF;
  IF viewer IS NULL THEN RETURN FALSE; END IF;
  IF viewer = subject OR app_info_manages(viewer, subject, fid, managed, creator) THEN RETURN TRUE; END IF;
  IF vis = 'private' THEN RETURN FALSE; END IF;
  home := app_family_id_for_person(subject);
  IF home IS NULL THEN RETURN FALSE; END IF;
  IF home = app_user_family_id() THEN RETURN TRUE; END IF;
  IF app_info_emergency_contact(viewer, home) THEN RETURN TRUE; END IF;
  RETURN vis IN ('extended', 'public') AND app_family_connected_to_viewer(home);
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_info_lineage_free(lid TEXT, subject TEXT, creator TEXT, managed BOOLEAN) RETURNS BOOLEAN AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM "member_info_entries" e
    WHERE e."lineage_id" = lid
      AND (e."person_id" <> subject OR e."created_by_person_id" <> creator OR e."managed_by_family" <> managed)
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_info_lineage_exists(lid TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (SELECT 1 FROM "member_info_entries" e WHERE e."lineage_id" = lid);
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_info_image_visible(iid TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM "member_info_entries" e
    WHERE e."image_id" = iid
      AND app_info_visible(e."lineage_id", e."person_id", e."family_id", e."managed_by_family", e."member_can_edit", e."created_by_person_id", e."visibility", e."has_secrets", e."deprecated_at" IS NOT NULL)
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_info_image_fits(iid TEXT, lid TEXT, subject TEXT) RETURNS BOOLEAN AS $$
  SELECT iid IS NULL OR EXISTS (
    SELECT 1 FROM "member_info_images" i WHERE i."id" = iid AND i."lineage_id" = lid AND i."person_id" = subject
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_info_type_family(tid TEXT) RETURNS TEXT AS $$
  SELECT "family_id" FROM "member_info_types" WHERE "id" = tid;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_info_version_visible(vid TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM "member_info_entries" e
    WHERE e."type_version_id" = vid
      AND app_info_visible(e."lineage_id", e."person_id", e."family_id", e."managed_by_family", e."member_can_edit", e."created_by_person_id", e."visibility", e."has_secrets", e."deprecated_at" IS NOT NULL)
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_info_version_fits(vid TEXT, tkey TEXT, ver INTEGER, subject TEXT, lid TEXT) RETURNS BOOLEAN AS $$
  SELECT vid IS NULL OR EXISTS (
    SELECT 1 FROM "member_info_type_versions" v
    JOIN "member_info_types" t ON t."id" = v."type_id"
    WHERE v."id" = vid AND t."key" = tkey AND v."version" = ver
      AND (
        t."family_id" = app_family_id_for_person(subject)
        OR EXISTS (
          SELECT 1 FROM "member_info_entries" e
          JOIN "member_info_type_versions" old ON old."id" = e."type_version_id"
          WHERE e."lineage_id" = lid AND e."person_id" = subject AND old."type_id" = t."id"
        )
      )
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_info_share_owned(sid TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (SELECT 1 FROM "member_info_shares" s WHERE s."id" = sid AND s."created_by_person_id" = app_user_person_id());
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- People whose entries the viewer can reach, with only what access checks need.
CREATE OR REPLACE FUNCTION app_info_context(subject TEXT)
RETURNS TABLE(person_id TEXT, family_id TEXT, kinship TEXT, access_role TEXT, is_child BOOLEAN, is_manager BOOLEAN) AS $$
  SELECT p."id", fm."family_id", COALESCE(fm."kinship", ''), COALESCE(fm."access_role", ''),
         app_info_is_child(p."id"), app_info_is_manager(p."id", fm."family_id")
  FROM "persons" p
  LEFT JOIN "family_memberships" fm ON fm."person_id" = p."id"
  WHERE p."id" = subject
    AND (
      p."id" = app_user_person_id()
      OR app_family_connected_to_viewer(fm."family_id")
      OR app_info_emergency_contact(app_user_person_id(), fm."family_id")
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_info_contact_people()
RETURNS TABLE(person_id TEXT, name TEXT, family_id TEXT, family_name TEXT) AS $$
  SELECT p."id",
         COALESCE(NULLIF(p."display_name", ''), NULLIF(TRIM(p."given_name" || ' ' || p."family_name"), ''), 'Family member'),
         f."id", f."name"
  FROM "extended_family_contacts" c
  JOIN "families" f ON f."id" = c."family_id"
  JOIN "family_memberships" fm ON fm."family_id" = c."family_id"
  JOIN "persons" p ON p."id" = fm."person_id"
  WHERE c."person_id" = app_user_person_id() AND c."emergency_priority" <> 'none';
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_info_share_people()
RETURNS TABLE(person_id TEXT, name TEXT) AS $$
  SELECT DISTINCT p."id",
         COALESCE(NULLIF(p."display_name", ''), NULLIF(TRIM(p."given_name" || ' ' || p."family_name"), ''), 'Family member')
  FROM "member_info_share_items" i
  JOIN "persons" p ON p."id" = i."person_id"
  WHERE i."share_id" = app_info_share_id();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Contact details for notifying an owner, only after the viewer has logged a reveal.
CREATE OR REPLACE FUNCTION app_info_notice_target(lid TEXT)
RETURNS TABLE(email TEXT, name TEXT) AS $$
  SELECT p."email", COALESCE(NULLIF(p."display_name", ''), NULLIF(p."given_name", ''), 'there')
  FROM "member_info_entries" e
  JOIN "persons" p ON p."id" = e."person_id"
  WHERE e."lineage_id" = lid AND e."deprecated_at" IS NULL AND e."has_secrets"
    AND e."person_id" <> app_user_person_id()
    AND app_info_visible(e."lineage_id", e."person_id", e."family_id", e."managed_by_family", e."member_can_edit", e."created_by_person_id", e."visibility", e."has_secrets", FALSE)
    AND (SELECT COUNT(*) FROM "member_info_access_events" a
         WHERE a."lineage_id" = lid AND a."viewer_person_id" = app_user_person_id() AND a."kind" = 'reveal'
           AND a."created_at" > (NOW() AT TIME ZONE 'UTC') - INTERVAL '1 hour') = 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

ALTER TABLE "member_info_types" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "member_info_types" FORCE ROW LEVEL SECURITY;
ALTER TABLE "member_info_type_versions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "member_info_type_versions" FORCE ROW LEVEL SECURITY;
ALTER TABLE "member_info_images" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "member_info_images" FORCE ROW LEVEL SECURITY;
ALTER TABLE "member_info_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "member_info_entries" FORCE ROW LEVEL SECURITY;
ALTER TABLE "member_info_shares" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "member_info_shares" FORCE ROW LEVEL SECURITY;
ALTER TABLE "member_info_share_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "member_info_share_items" FORCE ROW LEVEL SECURITY;
ALTER TABLE "member_info_access_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "member_info_access_events" FORCE ROW LEVEL SECURITY;

CREATE POLICY "member_info_types_select" ON "member_info_types" FOR SELECT
  USING (app_user_in_family("family_id"));
CREATE POLICY "member_info_types_insert" ON "member_info_types" FOR INSERT
  WITH CHECK (app_info_is_manager(app_user_person_id(), "family_id") AND "created_by_person_id" = app_user_person_id());
CREATE POLICY "member_info_types_update" ON "member_info_types" FOR UPDATE
  USING (app_info_is_manager(app_user_person_id(), "family_id"))
  WITH CHECK (app_info_is_manager(app_user_person_id(), "family_id"));

CREATE POLICY "member_info_type_versions_select" ON "member_info_type_versions" FOR SELECT
  USING (app_user_in_family(app_info_type_family("type_id")) OR app_info_version_visible("id"));
CREATE POLICY "member_info_type_versions_insert" ON "member_info_type_versions" FOR INSERT
  WITH CHECK (app_info_is_manager(app_user_person_id(), app_info_type_family("type_id")) AND "created_by_person_id" = app_user_person_id());

CREATE POLICY "member_info_entries_select" ON "member_info_entries" FOR SELECT
  USING (app_info_visible("lineage_id", "person_id", "family_id", "managed_by_family", "member_can_edit", "created_by_person_id", "visibility", "has_secrets", "deprecated_at" IS NOT NULL));
CREATE POLICY "member_info_entries_insert" ON "member_info_entries" FOR INSERT
  WITH CHECK (
    app_info_lineage_free("lineage_id", "person_id", "created_by_person_id", "managed_by_family")
    AND app_info_image_fits("image_id", "lineage_id", "person_id")
    AND app_info_version_fits("type_version_id", "type_key", "schema_version", "person_id", "lineage_id")
    AND (
      app_info_lineage_editable(app_user_person_id(), "lineage_id", "person_id")
      OR (
        "family_id" IS NOT DISTINCT FROM app_family_id_for_person("person_id")
        AND (
          ("person_id" = app_user_person_id() AND (
            ("created_by_person_id" = "person_id" AND NOT "managed_by_family" AND "member_can_edit")
            OR ("member_can_edit" AND app_info_lineage_exists("lineage_id"))
          ))
          OR (app_info_manages(app_user_person_id(), "person_id", "family_id", "managed_by_family", "created_by_person_id")
              AND (("managed_by_family" AND "created_by_person_id" = app_user_person_id()) OR app_info_lineage_exists("lineage_id")))
        )
      )
    )
  );
CREATE POLICY "member_info_entries_update" ON "member_info_entries" FOR UPDATE
  USING ("deprecated_at" IS NULL AND app_info_can_edit(app_user_person_id(), "person_id", "family_id", "managed_by_family", "member_can_edit", "created_by_person_id"))
  WITH CHECK (
    app_info_can_edit(app_user_person_id(), "person_id", "family_id", "managed_by_family", "member_can_edit", "created_by_person_id")
    AND app_info_image_fits("image_id", "lineage_id", "person_id")
    AND app_info_version_fits("type_version_id", "type_key", "schema_version", "person_id", "lineage_id")
  );
CREATE POLICY "member_info_entries_delete" ON "member_info_entries" FOR DELETE
  USING (app_info_can_edit(app_user_person_id(), "person_id", "family_id", "managed_by_family", "member_can_edit", "created_by_person_id"));

CREATE POLICY "member_info_images_select" ON "member_info_images" FOR SELECT
  USING (app_info_lineage_editable(app_user_person_id(), "lineage_id", "person_id") OR app_info_image_visible("id"));
CREATE POLICY "member_info_images_insert" ON "member_info_images" FOR INSERT
  WITH CHECK (app_info_lineage_editable(app_user_person_id(), "lineage_id", "person_id"));
CREATE POLICY "member_info_images_delete" ON "member_info_images" FOR DELETE
  USING (app_info_lineage_editable(app_user_person_id(), "lineage_id", "person_id"));

CREATE POLICY "member_info_shares_select" ON "member_info_shares" FOR SELECT
  USING ("created_by_person_id" = app_user_person_id() OR "id" = app_info_share_id());
CREATE POLICY "member_info_shares_insert" ON "member_info_shares" FOR INSERT
  WITH CHECK ("created_by_person_id" = app_user_person_id() AND NOT app_info_is_child("created_by_person_id")
    AND "family_id" IS NOT DISTINCT FROM app_user_family_id());
CREATE POLICY "member_info_shares_update" ON "member_info_shares" FOR UPDATE
  USING ("created_by_person_id" = app_user_person_id() OR "id" = app_info_share_id())
  WITH CHECK ("created_by_person_id" = app_user_person_id() OR "id" = app_info_share_id());
CREATE POLICY "member_info_shares_delete" ON "member_info_shares" FOR DELETE
  USING ("created_by_person_id" = app_user_person_id());

CREATE POLICY "member_info_share_items_select" ON "member_info_share_items" FOR SELECT
  USING (app_info_share_owned("share_id") OR "share_id" = app_info_share_id());
CREATE POLICY "member_info_share_items_insert" ON "member_info_share_items" FOR INSERT
  WITH CHECK (app_info_share_owned("share_id") AND app_info_lineage_editable(app_user_person_id(), "lineage_id", "person_id"));

CREATE POLICY "member_info_access_events_select" ON "member_info_access_events" FOR SELECT
  USING ("owner_person_id" = app_user_person_id() OR "viewer_person_id" = app_user_person_id()
    OR ("share_id" IS NOT NULL AND "share_id" = app_info_share_id()));
CREATE POLICY "member_info_access_events_insert" ON "member_info_access_events" FOR INSERT
  WITH CHECK (("kind" = 'reveal' AND "viewer_person_id" = app_user_person_id())
    OR ("kind" <> 'reveal' AND "viewer_person_id" IS NULL AND "share_id" = app_info_share_id()));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "member_info_types" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "member_info_type_versions" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "member_info_images" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "member_info_entries" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "member_info_shares" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "member_info_share_items" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "member_info_access_events" TO app_rls;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO app_rls;
  END IF;
END
$$;
