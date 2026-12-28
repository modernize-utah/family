-- Existing task checks recorded a single done/checked action. Keep those complete under the split flags.
UPDATE "turn_task_checks"
SET
  "verified" = true,
  "verified_at" = COALESCE("verified_at", "checked_at", "done_at"),
  "verified_by_person_id" = COALESCE("verified_by_person_id", "checked_by_person_id")
WHERE "done" = true;
