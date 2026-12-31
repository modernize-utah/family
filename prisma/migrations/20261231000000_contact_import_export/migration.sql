-- Contact import drafts, family tree links, and self-entry links.

ALTER TABLE "extended_family_contacts" ADD COLUMN "contact_email" TEXT NOT NULL DEFAULT '';
ALTER TABLE "extended_family_contacts" ADD COLUMN "deceased" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "contact_import_drafts" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "payload_cipher" TEXT NOT NULL,
  "results" TEXT NOT NULL DEFAULT '{}',
  "locked_until" TIMESTAMP(3),
  "expires_at" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "contact_import_drafts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "contact_import_drafts_family_id_person_id_idx" ON "contact_import_drafts"("family_id", "person_id");
CREATE INDEX "contact_import_drafts_person_id_idx" ON "contact_import_drafts"("person_id");
CREATE INDEX "contact_import_drafts_expires_at_idx" ON "contact_import_drafts"("expires_at");
ALTER TABLE "contact_import_drafts" ADD CONSTRAINT "contact_import_drafts_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "contact_import_drafts" ADD CONSTRAINT "contact_import_drafts_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "contact_import_events" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "contact_import_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "contact_import_events_family_id_created_at_idx" ON "contact_import_events"("family_id", "created_at");
ALTER TABLE "contact_import_events" ADD CONSTRAINT "contact_import_events_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "family_tree_links" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "from_person_id" TEXT NOT NULL,
  "to_person_id" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "family_tree_links_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "family_tree_links_type_check" CHECK ("type" IN ('parent_child', 'couple')),
  CONSTRAINT "family_tree_links_distinct_check" CHECK ("from_person_id" <> "to_person_id")
);
CREATE UNIQUE INDEX "family_tree_links_unique"
  ON "family_tree_links"("family_id", "from_person_id", "to_person_id", "type");
CREATE INDEX "family_tree_links_from_person_id_idx" ON "family_tree_links"("from_person_id");
CREATE INDEX "family_tree_links_to_person_id_idx" ON "family_tree_links"("to_person_id");
ALTER TABLE "family_tree_links" ADD CONSTRAINT "family_tree_links_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "family_tree_links" ADD CONSTRAINT "family_tree_links_from_person_id_fkey"
  FOREIGN KEY ("from_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "family_tree_links" ADD CONSTRAINT "family_tree_links_to_person_id_fkey"
  FOREIGN KEY ("to_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "contact_entry_links" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "created_by_person_id" TEXT,
  "label" TEXT NOT NULL,
  "token_hash" TEXT NOT NULL,
  "max_submissions" INTEGER NOT NULL DEFAULT 50,
  "submission_count" INTEGER NOT NULL DEFAULT 0,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "revoked_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "contact_entry_links_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "contact_entry_links_cap_check" CHECK ("submission_count" <= "max_submissions")
);
CREATE UNIQUE INDEX "contact_entry_links_token_hash_key" ON "contact_entry_links"("token_hash");
CREATE INDEX "contact_entry_links_family_id_idx" ON "contact_entry_links"("family_id");
CREATE INDEX "contact_entry_links_created_by_person_id_idx" ON "contact_entry_links"("created_by_person_id");
ALTER TABLE "contact_entry_links" ADD CONSTRAINT "contact_entry_links_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "contact_entry_links" ADD CONSTRAINT "contact_entry_links_created_by_person_id_fkey"
  FOREIGN KEY ("created_by_person_id") REFERENCES "persons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "contact_entry_submissions" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "link_id" TEXT NOT NULL,
  "payload_cipher" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "contact_entry_submissions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "contact_entry_submissions_family_id_created_at_idx" ON "contact_entry_submissions"("family_id", "created_at");
CREATE INDEX "contact_entry_submissions_link_id_idx" ON "contact_entry_submissions"("link_id");
ALTER TABLE "contact_entry_submissions" ADD CONSTRAINT "contact_entry_submissions_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "contact_entry_submissions" ADD CONSTRAINT "contact_entry_submissions_link_id_fkey"
  FOREIGN KEY ("link_id") REFERENCES "contact_entry_links"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Mirrors canManageFamilyMembers.
CREATE OR REPLACE FUNCTION app_contacts_manager(fid TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM "family_memberships" fm
    JOIN "persons" p ON p."id" = fm."person_id"
    WHERE fm."family_id" = fid
      AND fm."person_id" = app_user_person_id()
      AND fm."access_role" IN ('owner', 'editor')
      AND fm."kinship" NOT IN ('child', 'son', 'daughter')
      AND COALESCE(p."username", '') = ''
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Anonymous visitors reach one open link through the hash of its token.
CREATE OR REPLACE FUNCTION app_contact_entry_family() RETURNS TEXT AS $$
  SELECT f."name"
  FROM "contact_entry_links" l
  JOIN "families" f ON f."id" = l."family_id"
  WHERE l."token_hash" = NULLIF(current_setting('app.contact_entry_hash', true), '')
    AND l."revoked_at" IS NULL
    AND l."expires_at" > (NOW() AT TIME ZONE 'UTC')
    AND l."submission_count" < l."max_submissions"
  LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_contact_entry_submit(sid TEXT, payload TEXT) RETURNS BOOLEAN AS $$
DECLARE
  link RECORD;
BEGIN
  UPDATE "contact_entry_links" l
  SET "submission_count" = l."submission_count" + 1
  WHERE l."token_hash" = NULLIF(current_setting('app.contact_entry_hash', true), '')
    AND l."revoked_at" IS NULL
    AND l."expires_at" > (NOW() AT TIME ZONE 'UTC')
    AND l."submission_count" < l."max_submissions"
  RETURNING l."id", l."family_id" INTO link;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  INSERT INTO "contact_entry_submissions" ("id", "family_id", "link_id", "payload_cipher")
  VALUES (sid, link."family_id", link."id", payload);
  RETURN true;
END
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public;

-- The cleanup job can only remove expired drafts and stale usage records.
CREATE OR REPLACE FUNCTION app_contacts_cleanup() RETURNS INTEGER AS $$
DECLARE
  removed INTEGER;
BEGIN
  IF current_setting('app.contacts_job', true) IS DISTINCT FROM '1' THEN
    RETURN 0;
  END IF;
  DELETE FROM "contact_import_drafts" WHERE "expires_at" <= (NOW() AT TIME ZONE 'UTC');
  GET DIAGNOSTICS removed = ROW_COUNT;
  DELETE FROM "contact_import_events" WHERE "created_at" < (NOW() AT TIME ZONE 'UTC') - INTERVAL '2 days';
  RETURN removed;
END
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public;

ALTER TABLE "contact_import_drafts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contact_import_drafts" FORCE ROW LEVEL SECURITY;
CREATE POLICY "contact_import_drafts_owner" ON "contact_import_drafts" FOR ALL
  USING ("person_id" = app_user_person_id() AND app_contacts_manager("family_id"))
  WITH CHECK ("person_id" = app_user_person_id() AND app_contacts_manager("family_id"));

ALTER TABLE "contact_import_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contact_import_events" FORCE ROW LEVEL SECURITY;
CREATE POLICY "contact_import_events_select" ON "contact_import_events" FOR SELECT
  USING (app_contacts_manager("family_id"));
CREATE POLICY "contact_import_events_insert" ON "contact_import_events" FOR INSERT
  WITH CHECK (app_contacts_manager("family_id"));

ALTER TABLE "family_tree_links" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "family_tree_links" FORCE ROW LEVEL SECURITY;
CREATE POLICY "family_tree_links_select" ON "family_tree_links" FOR SELECT
  USING (app_user_in_family("family_id"));
CREATE POLICY "family_tree_links_insert" ON "family_tree_links" FOR INSERT
  WITH CHECK (app_contacts_manager("family_id"));
CREATE POLICY "family_tree_links_delete" ON "family_tree_links" FOR DELETE
  USING (app_contacts_manager("family_id"));

ALTER TABLE "contact_entry_links" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contact_entry_links" FORCE ROW LEVEL SECURITY;
CREATE POLICY "contact_entry_links_manage" ON "contact_entry_links" FOR ALL
  USING (app_contacts_manager("family_id"))
  WITH CHECK (app_contacts_manager("family_id"));

ALTER TABLE "contact_entry_submissions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contact_entry_submissions" FORCE ROW LEVEL SECURITY;
CREATE POLICY "contact_entry_submissions_select" ON "contact_entry_submissions" FOR SELECT
  USING (app_contacts_manager("family_id"));
CREATE POLICY "contact_entry_submissions_delete" ON "contact_entry_submissions" FOR DELETE
  USING (app_contacts_manager("family_id"));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "contact_import_drafts" TO app_rls;
    GRANT SELECT, INSERT ON "contact_import_events" TO app_rls;
    GRANT SELECT, INSERT, DELETE ON "family_tree_links" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "contact_entry_links" TO app_rls;
    GRANT SELECT, DELETE ON "contact_entry_submissions" TO app_rls;
    GRANT EXECUTE ON FUNCTION app_contacts_manager(TEXT) TO app_rls;
    GRANT EXECUTE ON FUNCTION app_contact_entry_family() TO app_rls;
    GRANT EXECUTE ON FUNCTION app_contact_entry_submit(TEXT, TEXT) TO app_rls;
    GRANT EXECUTE ON FUNCTION app_contacts_cleanup() TO app_rls;
  END IF;
END
$$;
