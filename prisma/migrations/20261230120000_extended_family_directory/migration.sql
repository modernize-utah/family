-- Extended family directory, with emergency-contact designation moved onto those people.

CREATE TABLE "extended_family_contacts" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "relationship" TEXT NOT NULL DEFAULT 'other',
  "emergency_priority" TEXT NOT NULL DEFAULT 'none',
  "notes" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "extended_family_contacts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "extended_family_contacts_relationship_check"
    CHECK ("relationship" IN ('parents', 'children', 'siblings', 'in_laws', 'grandparents', 'grandchildren', 'other')),
  CONSTRAINT "extended_family_contacts_emergency_priority_check"
    CHECK ("emergency_priority" IN ('none', 'primary', 'secondary', 'alternate'))
);

CREATE UNIQUE INDEX "extended_family_contacts_family_id_person_id_key"
  ON "extended_family_contacts"("family_id", "person_id");
CREATE UNIQUE INDEX "extended_family_contacts_one_primary_per_family"
  ON "extended_family_contacts"("family_id") WHERE "emergency_priority" = 'primary';
CREATE UNIQUE INDEX "extended_family_contacts_one_secondary_per_family"
  ON "extended_family_contacts"("family_id") WHERE "emergency_priority" = 'secondary';
CREATE INDEX "extended_family_contacts_family_id_idx" ON "extended_family_contacts"("family_id");
CREATE INDEX "extended_family_contacts_person_id_idx" ON "extended_family_contacts"("person_id");
ALTER TABLE "extended_family_contacts"
  ADD CONSTRAINT "extended_family_contacts_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "extended_family_contacts"
  ADD CONSTRAINT "extended_family_contacts_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "extended_family_contact_relationships" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "extended_family_contact_id" TEXT NOT NULL,
  "member_person_id" TEXT NOT NULL,
  "relationship" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "extended_family_contact_relationships_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "extended_family_contact_relationships_contact_member_key"
  ON "extended_family_contact_relationships"("extended_family_contact_id", "member_person_id");
CREATE INDEX "extended_family_contact_relationships_family_id_idx"
  ON "extended_family_contact_relationships"("family_id");
CREATE INDEX "extended_family_contact_relationships_member_person_id_idx"
  ON "extended_family_contact_relationships"("member_person_id");
ALTER TABLE "extended_family_contact_relationships"
  ADD CONSTRAINT "extended_family_contact_relationships_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "extended_family_contact_relationships"
  ADD CONSTRAINT "extended_family_contact_relationships_contact_id_fkey"
  FOREIGN KEY ("extended_family_contact_id") REFERENCES "extended_family_contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "extended_family_contact_relationships"
  ADD CONSTRAINT "extended_family_contact_relationships_member_person_id_fkey"
  FOREIGN KEY ("member_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "extended_family_contacts" (
  "id", "family_id", "person_id", "relationship", "emergency_priority", "notes", "created_at", "updated_at"
)
SELECT
  "id",
  "family_id",
  "person_id",
  'other',
  "priority",
  "notes",
  "created_at",
  "updated_at"
FROM "emergency_contacts";

INSERT INTO "extended_family_contact_relationships" (
  "id", "family_id", "extended_family_contact_id", "member_person_id", "relationship", "created_at", "updated_at"
)
SELECT
  "id",
  "family_id",
  "emergency_contact_id",
  "member_person_id",
  "relationship",
  "created_at",
  "updated_at"
FROM "emergency_contact_relationships";

CREATE OR REPLACE FUNCTION app_person_is_family_extended_contact(pid TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "extended_family_contacts" efc
    WHERE efc."person_id" = pid
      AND (
        efc."family_id" = app_current_family_id()
        OR app_user_in_family(efc."family_id")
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
    OR app_person_is_family_extended_contact("id")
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

DROP POLICY IF EXISTS "addresses_select" ON "addresses";
CREATE POLICY "addresses_select" ON "addresses"
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM "person_addresses" pa
      WHERE pa."address_id" = "addresses"."id"
        AND (
          pa."person_id" = app_user_person_id()
          OR app_person_linked_to_viewer(pa."person_id")
          OR app_person_is_family_extended_contact(pa."person_id")
        )
    )
    OR (
      NOT EXISTS (
        SELECT 1 FROM "person_addresses" pa
        WHERE pa."address_id" = "addresses"."id"
      )
      AND (
        app_user_person_id() IS NOT NULL
        OR app_current_family_id() IS NOT NULL
      )
    )
  );

DROP POLICY IF EXISTS "person_addresses_select" ON "person_addresses";
CREATE POLICY "person_addresses_select" ON "person_addresses"
  FOR SELECT
  USING (
    "person_id" = app_user_person_id()
    OR app_person_linked_to_viewer("person_id")
    OR app_person_is_family_extended_contact("person_id")
  );

ALTER TABLE "extended_family_contacts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "extended_family_contacts" FORCE ROW LEVEL SECURITY;
ALTER TABLE "extended_family_contact_relationships" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "extended_family_contact_relationships" FORCE ROW LEVEL SECURITY;

CREATE POLICY "extended_family_contacts_select" ON "extended_family_contacts"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "extended_family_contacts_insert" ON "extended_family_contacts"
  FOR INSERT
  WITH CHECK (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "extended_family_contacts_update" ON "extended_family_contacts"
  FOR UPDATE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  )
  WITH CHECK (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "extended_family_contacts_delete" ON "extended_family_contacts"
  FOR DELETE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "extended_family_contact_relationships_select" ON "extended_family_contact_relationships"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "extended_family_contact_relationships_insert" ON "extended_family_contact_relationships"
  FOR INSERT
  WITH CHECK (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "extended_family_contact_relationships_update" ON "extended_family_contact_relationships"
  FOR UPDATE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  )
  WITH CHECK (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "extended_family_contact_relationships_delete" ON "extended_family_contact_relationships"
  FOR DELETE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

DROP TABLE "emergency_contact_relationships";
DROP TABLE "emergency_contacts";
DROP FUNCTION IF EXISTS app_person_is_family_emergency_contact(TEXT);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "extended_family_contacts" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "extended_family_contact_relationships" TO app_rls;
    GRANT EXECUTE ON FUNCTION app_person_is_family_extended_contact(TEXT) TO app_rls;
  END IF;
END
$$;
