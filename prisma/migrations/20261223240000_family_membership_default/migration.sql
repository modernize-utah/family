-- Per-person default family. Only one membership per person can be default.

ALTER TABLE "family_memberships" ADD COLUMN "default" BOOLEAN NOT NULL DEFAULT false;

WITH ranked AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (PARTITION BY "person_id" ORDER BY "created_at", "id") AS rn
  FROM "family_memberships"
)
UPDATE "family_memberships" AS membership
SET "default" = true
FROM ranked
WHERE membership."id" = ranked."id"
  AND ranked.rn = 1;

CREATE UNIQUE INDEX "family_memberships_person_default_key"
  ON "family_memberships" ("person_id")
  WHERE "default" = true;
