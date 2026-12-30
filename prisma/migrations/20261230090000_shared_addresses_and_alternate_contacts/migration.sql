-- Shared household addresses, plus alternate emergency contacts.

CREATE TABLE "person_addresses" (
  "id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "address_id" TEXT NOT NULL,
  "is_primary" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "person_addresses_pkey" PRIMARY KEY ("id")
);

INSERT INTO "person_addresses" ("id", "person_id", "address_id", "is_primary", "created_at", "updated_at")
SELECT
  'pad_' || "id",
  "person_id",
  "id",
  "is_primary",
  "created_at",
  "updated_at"
FROM "addresses";

CREATE UNIQUE INDEX "person_addresses_person_id_address_id_key" ON "person_addresses"("person_id", "address_id");
CREATE UNIQUE INDEX "person_addresses_one_primary_per_person" ON "person_addresses"("person_id") WHERE "is_primary" = true;
CREATE INDEX "person_addresses_person_id_idx" ON "person_addresses"("person_id");
CREATE INDEX "person_addresses_address_id_idx" ON "person_addresses"("address_id");
ALTER TABLE "person_addresses"
  ADD CONSTRAINT "person_addresses_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "person_addresses"
  ADD CONSTRAINT "person_addresses_address_id_fkey"
  FOREIGN KEY ("address_id") REFERENCES "addresses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

DROP POLICY IF EXISTS "addresses_select" ON "addresses";
DROP POLICY IF EXISTS "addresses_insert" ON "addresses";
DROP POLICY IF EXISTS "addresses_update" ON "addresses";
DROP POLICY IF EXISTS "addresses_delete" ON "addresses";

DROP INDEX IF EXISTS "addresses_one_primary_per_person";
DROP INDEX IF EXISTS "addresses_person_id_idx";
ALTER TABLE "addresses" DROP CONSTRAINT IF EXISTS "addresses_person_id_fkey";
ALTER TABLE "addresses" DROP COLUMN "person_id";
ALTER TABLE "addresses" DROP COLUMN "is_primary";

ALTER TABLE "emergency_contacts" DROP CONSTRAINT IF EXISTS "emergency_contacts_priority_check";
DROP INDEX IF EXISTS "emergency_contacts_family_id_priority_key";
ALTER TABLE "emergency_contacts"
  ADD CONSTRAINT "emergency_contacts_priority_check"
  CHECK ("priority" IN ('primary', 'secondary', 'alternate'));
CREATE UNIQUE INDEX "emergency_contacts_one_primary_per_family"
  ON "emergency_contacts"("family_id") WHERE "priority" = 'primary';
CREATE UNIQUE INDEX "emergency_contacts_one_secondary_per_family"
  ON "emergency_contacts"("family_id") WHERE "priority" = 'secondary';

CREATE POLICY "addresses_select" ON "addresses"
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM "person_addresses" pa
      WHERE pa."address_id" = "addresses"."id"
        AND (
          pa."person_id" = app_user_person_id()
          OR app_person_linked_to_viewer(pa."person_id")
          OR app_person_is_family_emergency_contact(pa."person_id")
        )
    )
  );

CREATE POLICY "addresses_insert" ON "addresses"
  FOR INSERT
  WITH CHECK (
    app_user_person_id() IS NOT NULL
    OR app_current_family_id() IS NOT NULL
  );

CREATE POLICY "addresses_update" ON "addresses"
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM "person_addresses" pa
      WHERE pa."address_id" = "addresses"."id"
        AND (
          pa."person_id" = app_user_person_id()
          OR app_current_family_id() IS NOT NULL
        )
    )
  )
  WITH CHECK (
    app_user_person_id() IS NOT NULL
    OR app_current_family_id() IS NOT NULL
  );

CREATE POLICY "addresses_delete" ON "addresses"
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM "person_addresses" pa
      WHERE pa."address_id" = "addresses"."id"
        AND (
          pa."person_id" = app_user_person_id()
          OR app_current_family_id() IS NOT NULL
        )
    )
    OR NOT EXISTS (
      SELECT 1 FROM "person_addresses" pa
      WHERE pa."address_id" = "addresses"."id"
    )
  );

ALTER TABLE "person_addresses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "person_addresses" FORCE ROW LEVEL SECURITY;

CREATE POLICY "person_addresses_select" ON "person_addresses"
  FOR SELECT
  USING (
    "person_id" = app_user_person_id()
    OR app_person_linked_to_viewer("person_id")
    OR app_person_is_family_emergency_contact("person_id")
  );

CREATE POLICY "person_addresses_insert" ON "person_addresses"
  FOR INSERT
  WITH CHECK (
    "person_id" = app_user_person_id()
    OR app_current_family_id() IS NOT NULL
  );

CREATE POLICY "person_addresses_update" ON "person_addresses"
  FOR UPDATE
  USING (
    "person_id" = app_user_person_id()
    OR app_current_family_id() IS NOT NULL
  )
  WITH CHECK (
    "person_id" = app_user_person_id()
    OR app_current_family_id() IS NOT NULL
  );

CREATE POLICY "person_addresses_delete" ON "person_addresses"
  FOR DELETE
  USING (
    "person_id" = app_user_person_id()
    OR app_current_family_id() IS NOT NULL
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "person_addresses" TO app_rls;
  END IF;
END
$$;
