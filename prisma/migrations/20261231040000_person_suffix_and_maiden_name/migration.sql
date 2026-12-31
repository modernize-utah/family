-- Optional suffix and maiden name live on the person row, so members without
-- an account can have them and they survive when that person claims an account.

ALTER TABLE "persons" ADD COLUMN "suffix" TEXT NOT NULL DEFAULT '';
ALTER TABLE "persons" ADD COLUMN "maiden_name" TEXT NOT NULL DEFAULT '';

-- Give people who already have visibility settings the default for the new fields.
ALTER TABLE "person_field_visibilities" NO FORCE ROW LEVEL SECURITY;

INSERT INTO "person_field_visibilities" ("id", "person_id", "field_key", "visibility", "created_at", "updated_at")
SELECT
  'pfv_' || substr(md5(existing."person_id" || ':' || keys.field_key), 1, 24),
  existing."person_id",
  keys.field_key,
  'immediate',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM (SELECT DISTINCT "person_id" FROM "person_field_visibilities") existing
CROSS JOIN (VALUES ('suffix'), ('maidenName')) AS keys(field_key)
ON CONFLICT DO NOTHING;

ALTER TABLE "person_field_visibilities" FORCE ROW LEVEL SECURITY;
