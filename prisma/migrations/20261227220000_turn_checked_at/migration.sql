-- Record the time a slotted turn assignment was checked.

ALTER TABLE "turn_completions"
  ADD COLUMN "checked_at" TIMESTAMP(3);
