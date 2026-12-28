-- Richer responsibility tasks, split tracking flags, and schedule "when" values.

ALTER TABLE "turns"
  ADD COLUMN "when_value" INTEGER,
  ADD COLUMN "track_if_done" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "requires_check" BOOLEAN NOT NULL DEFAULT false;

UPDATE "turns"
SET
  "when_value" = "weekday",
  "track_if_done" = "track_completion",
  "requires_check" = "track_completion";

ALTER TABLE "turn_tasks"
  ADD COLUMN "instructions" TEXT NOT NULL DEFAULT '';

ALTER TABLE "turn_task_checks"
  ADD COLUMN "done_at" TIMESTAMP(3),
  ADD COLUMN "verified" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "verified_at" TIMESTAMP(3),
  ADD COLUMN "verified_by_person_id" TEXT;

UPDATE "turn_task_checks"
SET "done_at" = "checked_at"
WHERE "done" = true;

ALTER TABLE "turn_task_checks"
  ADD CONSTRAINT "turn_task_checks_verified_by_person_id_fkey"
  FOREIGN KEY ("verified_by_person_id") REFERENCES "persons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "turn_task_checklist_items" (
  "id" TEXT NOT NULL,
  "task_id" TEXT NOT NULL,
  "turn_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "turn_task_checklist_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "turn_task_checklist_items_task_id_position_key"
  ON "turn_task_checklist_items"("task_id", "position");
CREATE INDEX "turn_task_checklist_items_turn_id_idx" ON "turn_task_checklist_items"("turn_id");
CREATE INDEX "turn_task_checklist_items_family_id_idx" ON "turn_task_checklist_items"("family_id");
ALTER TABLE "turn_task_checklist_items"
  ADD CONSTRAINT "turn_task_checklist_items_task_id_fkey"
  FOREIGN KEY ("task_id") REFERENCES "turn_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_task_checklist_items"
  ADD CONSTRAINT "turn_task_checklist_items_turn_id_fkey"
  FOREIGN KEY ("turn_id") REFERENCES "turns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_task_checklist_items"
  ADD CONSTRAINT "turn_task_checklist_items_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "turn_task_checklist_checks" (
  "id" TEXT NOT NULL,
  "turn_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "task_id" TEXT NOT NULL,
  "item_id" TEXT NOT NULL,
  "round_number" INTEGER NOT NULL,
  "person_id" TEXT NOT NULL,
  "done" BOOLEAN NOT NULL DEFAULT false,
  "checked_at" TIMESTAMP(3),
  "checked_by_person_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "turn_task_checklist_checks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "turn_task_checklist_checks_item_id_round_number_person_id_key"
  ON "turn_task_checklist_checks"("item_id", "round_number", "person_id");
CREATE INDEX "turn_task_checklist_checks_turn_id_round_number_idx"
  ON "turn_task_checklist_checks"("turn_id", "round_number");
CREATE INDEX "turn_task_checklist_checks_family_id_idx" ON "turn_task_checklist_checks"("family_id");
ALTER TABLE "turn_task_checklist_checks"
  ADD CONSTRAINT "turn_task_checklist_checks_turn_id_fkey"
  FOREIGN KEY ("turn_id") REFERENCES "turns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_task_checklist_checks"
  ADD CONSTRAINT "turn_task_checklist_checks_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_task_checklist_checks"
  ADD CONSTRAINT "turn_task_checklist_checks_item_id_fkey"
  FOREIGN KEY ("item_id") REFERENCES "turn_task_checklist_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_task_checklist_checks"
  ADD CONSTRAINT "turn_task_checklist_checks_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_task_checklist_checks"
  ADD CONSTRAINT "turn_task_checklist_checks_checked_by_person_id_fkey"
  FOREIGN KEY ("checked_by_person_id") REFERENCES "persons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "turn_task_checklist_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "turn_task_checklist_items" FORCE ROW LEVEL SECURITY;
ALTER TABLE "turn_task_checklist_checks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "turn_task_checklist_checks" FORCE ROW LEVEL SECURITY;

CREATE POLICY "turn_task_checklist_items_select" ON "turn_task_checklist_items"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_task_checklist_items_insert" ON "turn_task_checklist_items"
  FOR INSERT
  WITH CHECK (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_task_checklist_items_update" ON "turn_task_checklist_items"
  FOR UPDATE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  )
  WITH CHECK (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_task_checklist_items_delete" ON "turn_task_checklist_items"
  FOR DELETE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_task_checklist_checks_select" ON "turn_task_checklist_checks"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_task_checklist_checks_insert" ON "turn_task_checklist_checks"
  FOR INSERT
  WITH CHECK (
    app_person_in_family("person_id", "family_id")
    AND (
      "family_id" = app_current_family_id()
      OR app_user_in_family("family_id")
    )
  );

CREATE POLICY "turn_task_checklist_checks_update" ON "turn_task_checklist_checks"
  FOR UPDATE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  )
  WITH CHECK (
    app_person_in_family("person_id", "family_id")
  );

CREATE POLICY "turn_task_checklist_items_reminder_job_select" ON "turn_task_checklist_items"
  FOR SELECT
  USING (app_assignment_job());

CREATE POLICY "turn_task_checklist_checks_reminder_job_select" ON "turn_task_checklist_checks"
  FOR SELECT
  USING (app_assignment_job());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "turn_task_checklist_items" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "turn_task_checklist_checks" TO app_rls;
  END IF;
END
$$;
