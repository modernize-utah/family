-- People removed from the tree stay in the family, but household links must not put them back.

CREATE TABLE "family_tree_detachments" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "family_tree_detachments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "family_tree_detachments_family_id_person_id_key"
  ON "family_tree_detachments"("family_id", "person_id");
CREATE INDEX "family_tree_detachments_person_id_idx" ON "family_tree_detachments"("person_id");

ALTER TABLE "family_tree_detachments"
  ADD CONSTRAINT "family_tree_detachments_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "family_tree_detachments"
  ADD CONSTRAINT "family_tree_detachments_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "family_tree_detachments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "family_tree_detachments" FORCE ROW LEVEL SECURITY;
CREATE POLICY "family_tree_detachments_select" ON "family_tree_detachments" FOR SELECT
  USING (app_user_in_family("family_id"));
CREATE POLICY "family_tree_detachments_insert" ON "family_tree_detachments" FOR INSERT
  WITH CHECK (app_contacts_manager("family_id"));
CREATE POLICY "family_tree_detachments_delete" ON "family_tree_detachments" FOR DELETE
  USING (app_contacts_manager("family_id"));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, DELETE ON "family_tree_detachments" TO app_rls;
  END IF;
END
$$;
