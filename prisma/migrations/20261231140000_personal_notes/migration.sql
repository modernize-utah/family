-- Personal markdown notes owned by a person, with private images.

ALTER TABLE "notes" ADD COLUMN "person_id" TEXT;

UPDATE "notes" AS n
SET "person_id" = p."id"
FROM "memberships" AS m
JOIN "persons" AS p ON p."user_id" = m."user_id"
WHERE n."tenant_id" = m."tenant_id"
  AND m."role" = 'owner'
  AND n."person_id" IS NULL;

UPDATE "notes" AS n
SET "person_id" = p."id"
FROM "memberships" AS m
JOIN "persons" AS p ON p."user_id" = m."user_id"
WHERE n."tenant_id" = m."tenant_id"
  AND n."person_id" IS NULL;

DELETE FROM "notes" WHERE "person_id" IS NULL;

ALTER TABLE "notes" ALTER COLUMN "person_id" SET NOT NULL;
ALTER TABLE "notes" ALTER COLUMN "title" SET DEFAULT '';

DROP POLICY "notes_isolation" ON "notes";

ALTER TABLE "notes" DROP CONSTRAINT "notes_tenant_id_fkey";
DROP INDEX "notes_tenant_id_created_at_idx";
ALTER TABLE "notes" DROP COLUMN "tenant_id";

CREATE INDEX "notes_person_id_updated_at_idx" ON "notes"("person_id", "updated_at");
ALTER TABLE "notes"
  ADD CONSTRAINT "notes_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE POLICY "notes_all" ON "notes"
  FOR ALL
  USING ("person_id" = app_user_person_id())
  WITH CHECK ("person_id" = app_user_person_id());

CREATE TABLE "note_images" (
  "id" TEXT NOT NULL,
  "note_id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "filename" TEXT NOT NULL,
  "media_type" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "width" INTEGER,
  "height" INTEGER,
  "data" BYTEA NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "note_images_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "note_images_note_id_idx" ON "note_images"("note_id");
CREATE INDEX "note_images_person_id_idx" ON "note_images"("person_id");
ALTER TABLE "note_images"
  ADD CONSTRAINT "note_images_note_id_fkey"
  FOREIGN KEY ("note_id") REFERENCES "notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "note_images"
  ADD CONSTRAINT "note_images_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "note_images" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "note_images" FORCE ROW LEVEL SECURITY;

CREATE POLICY "note_images_all" ON "note_images"
  FOR ALL
  USING (
    "person_id" = app_user_person_id()
    AND EXISTS (
      SELECT 1 FROM "notes" n
      WHERE n."id" = "note_images"."note_id"
        AND n."person_id" = "note_images"."person_id"
    )
  )
  WITH CHECK (
    "person_id" = app_user_person_id()
    AND EXISTS (
      SELECT 1 FROM "notes" n
      WHERE n."id" = "note_images"."note_id"
        AND n."person_id" = "note_images"."person_id"
    )
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "notes" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "note_images" TO app_rls;
  END IF;
END
$$;
