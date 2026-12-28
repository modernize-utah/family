-- Split Turns from Responsibilities and allow recording without rotation.

ALTER TABLE "turns"
  ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'turn',
  ADD COLUMN "rotate" BOOLEAN NOT NULL DEFAULT true;

UPDATE "turns"
SET "kind" = 'responsibility'
WHERE EXISTS (
  SELECT 1
  FROM "turn_slots"
  WHERE "turn_slots"."turn_id" = "turns"."id"
);

CREATE INDEX "turns_family_id_kind_idx" ON "turns"("family_id", "kind");
