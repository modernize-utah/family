-- Addresses for people, plus family emergency contacts that may not be members yet.

CREATE TABLE "addresses" (
  "id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "line1" TEXT NOT NULL,
  "line2" TEXT NOT NULL DEFAULT '',
  "city" TEXT NOT NULL,
  "region" TEXT NOT NULL,
  "postal_code" TEXT NOT NULL,
  "country" TEXT NOT NULL,
  "is_primary" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "addresses_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "addresses_person_id_idx" ON "addresses"("person_id");
CREATE UNIQUE INDEX "addresses_one_primary_per_person" ON "addresses"("person_id") WHERE "is_primary" = true;
ALTER TABLE "addresses"
  ADD CONSTRAINT "addresses_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "emergency_contacts" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "priority" TEXT NOT NULL,
  "notes" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "emergency_contacts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "emergency_contacts_priority_check" CHECK ("priority" IN ('primary', 'secondary'))
);

CREATE UNIQUE INDEX "emergency_contacts_family_id_priority_key" ON "emergency_contacts"("family_id", "priority");
CREATE UNIQUE INDEX "emergency_contacts_family_id_person_id_key" ON "emergency_contacts"("family_id", "person_id");
CREATE INDEX "emergency_contacts_family_id_idx" ON "emergency_contacts"("family_id");
CREATE INDEX "emergency_contacts_person_id_idx" ON "emergency_contacts"("person_id");
ALTER TABLE "emergency_contacts"
  ADD CONSTRAINT "emergency_contacts_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "emergency_contacts"
  ADD CONSTRAINT "emergency_contacts_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "emergency_contact_relationships" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "emergency_contact_id" TEXT NOT NULL,
  "member_person_id" TEXT NOT NULL,
  "relationship" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "emergency_contact_relationships_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "emergency_contact_relationships_contact_member_key"
  ON "emergency_contact_relationships"("emergency_contact_id", "member_person_id");
CREATE INDEX "emergency_contact_relationships_family_id_idx" ON "emergency_contact_relationships"("family_id");
CREATE INDEX "emergency_contact_relationships_member_person_id_idx" ON "emergency_contact_relationships"("member_person_id");
ALTER TABLE "emergency_contact_relationships"
  ADD CONSTRAINT "emergency_contact_relationships_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "emergency_contact_relationships"
  ADD CONSTRAINT "emergency_contact_relationships_emergency_contact_id_fkey"
  FOREIGN KEY ("emergency_contact_id") REFERENCES "emergency_contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "emergency_contact_relationships"
  ADD CONSTRAINT "emergency_contact_relationships_member_person_id_fkey"
  FOREIGN KEY ("member_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION app_person_is_family_emergency_contact(pid TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "emergency_contacts" ec
    WHERE ec."person_id" = pid
      AND (
        ec."family_id" = app_current_family_id()
        OR app_user_in_family(ec."family_id")
      )
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

DROP POLICY IF EXISTS "persons_visible" ON "persons";
CREATE POLICY "persons_visible" ON "persons"
  FOR SELECT
  USING (
    "user_id" = app_current_user_id()
    OR "email" = app_lookup_email()
    OR "created_by_user_id" = app_current_user_id()
    OR app_person_is_family_emergency_contact("id")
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

ALTER TABLE "addresses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "addresses" FORCE ROW LEVEL SECURITY;
ALTER TABLE "emergency_contacts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "emergency_contacts" FORCE ROW LEVEL SECURITY;
ALTER TABLE "emergency_contact_relationships" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "emergency_contact_relationships" FORCE ROW LEVEL SECURITY;

CREATE POLICY "addresses_select" ON "addresses"
  FOR SELECT
  USING (
    "person_id" = app_user_person_id()
    OR app_person_linked_to_viewer("person_id")
    OR app_person_is_family_emergency_contact("person_id")
  );

CREATE POLICY "addresses_insert" ON "addresses"
  FOR INSERT
  WITH CHECK (
    "person_id" = app_user_person_id()
    OR app_current_family_id() IS NOT NULL
  );

CREATE POLICY "addresses_update" ON "addresses"
  FOR UPDATE
  USING (
    "person_id" = app_user_person_id()
    OR app_current_family_id() IS NOT NULL
  )
  WITH CHECK (
    "person_id" = app_user_person_id()
    OR app_current_family_id() IS NOT NULL
  );

CREATE POLICY "addresses_delete" ON "addresses"
  FOR DELETE
  USING (
    "person_id" = app_user_person_id()
    OR app_current_family_id() IS NOT NULL
  );

CREATE POLICY "emergency_contacts_select" ON "emergency_contacts"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "emergency_contacts_insert" ON "emergency_contacts"
  FOR INSERT
  WITH CHECK (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "emergency_contacts_update" ON "emergency_contacts"
  FOR UPDATE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  )
  WITH CHECK (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "emergency_contacts_delete" ON "emergency_contacts"
  FOR DELETE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "emergency_contact_relationships_select" ON "emergency_contact_relationships"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "emergency_contact_relationships_insert" ON "emergency_contact_relationships"
  FOR INSERT
  WITH CHECK (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "emergency_contact_relationships_update" ON "emergency_contact_relationships"
  FOR UPDATE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  )
  WITH CHECK (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "emergency_contact_relationships_delete" ON "emergency_contact_relationships"
  FOR DELETE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "addresses" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "emergency_contacts" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "emergency_contact_relationships" TO app_rls;
    GRANT EXECUTE ON FUNCTION app_person_is_family_emergency_contact(TEXT) TO app_rls;
  END IF;
END
$$;
