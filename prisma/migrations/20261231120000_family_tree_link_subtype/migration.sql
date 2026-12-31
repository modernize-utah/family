-- Pedigree links keep a GEDCOM-style subtype, such as biological or married.

ALTER TABLE "family_tree_links" ADD COLUMN "subtype" TEXT NOT NULL DEFAULT 'biological';
ALTER TABLE "family_tree_links" ADD CONSTRAINT "family_tree_links_subtype_check"
  CHECK ("subtype" IN ('biological', 'adoptive', 'step', 'guardian', 'married', 'partnered'));

CREATE POLICY "family_tree_links_update" ON "family_tree_links" FOR UPDATE
  USING (app_contacts_manager("family_id"))
  WITH CHECK (app_contacts_manager("family_id"));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT UPDATE ON "family_tree_links" TO app_rls;
  END IF;
END
$$;
