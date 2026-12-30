-- Interested In and Not Interested In entries on a person's profile.

CREATE TABLE "interests" (
  "id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "level" INTEGER NOT NULL,
  "visibility" TEXT NOT NULL DEFAULT 'immediate',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "interests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "interests_kind_check" CHECK ("kind" IN ('interested', 'not_interested')),
  CONSTRAINT "interests_level_check" CHECK ("level" BETWEEN 1 AND 5),
  CONSTRAINT "interests_visibility_check" CHECK ("visibility" IN ('public', 'immediate', 'extended', 'private'))
);

CREATE INDEX "interests_person_id_idx" ON "interests"("person_id");
CREATE INDEX "interests_person_id_kind_idx" ON "interests"("person_id", "kind");
ALTER TABLE "interests"
  ADD CONSTRAINT "interests_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "interests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "interests" FORCE ROW LEVEL SECURITY;

CREATE POLICY "interests_select" ON "interests"
  FOR SELECT
  USING (
    "person_id" = app_user_person_id()
    OR (
      "visibility" = 'public'
      AND EXISTS (
        SELECT 1 FROM "persons" p
        WHERE p."id" = "interests"."person_id"
          AND p."slug" = app_public_profile_slug()
      )
    )
    OR app_person_linked_to_viewer("person_id")
  );

CREATE POLICY "interests_insert" ON "interests"
  FOR INSERT WITH CHECK ("person_id" = app_user_person_id());
CREATE POLICY "interests_update" ON "interests"
  FOR UPDATE USING ("person_id" = app_user_person_id()) WITH CHECK ("person_id" = app_user_person_id());
CREATE POLICY "interests_delete" ON "interests"
  FOR DELETE USING ("person_id" = app_user_person_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "interests" TO app_rls;
  END IF;
END
$$;
