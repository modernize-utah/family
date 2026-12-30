-- Prisma create() uses INSERT ... RETURNING, which also applies SELECT policies.
-- A new address has no person_addresses row yet, so allow that unlinked read.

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
          OR app_person_is_family_emergency_contact(pa."person_id")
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
