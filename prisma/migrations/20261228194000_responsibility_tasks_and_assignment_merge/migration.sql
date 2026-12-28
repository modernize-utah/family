-- Merge assignment fields onto responsibilities, add task lists, and copy existing assignments.

ALTER TABLE "turns"
  ADD COLUMN "deadline" TIMESTAMP(3),
  ADD COLUMN "time_zone" TEXT NOT NULL DEFAULT 'UTC',
  ADD COLUMN "priority" TEXT NOT NULL DEFAULT 'Normal',
  ADD COLUMN "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "reminder_before_minutes" INTEGER,
  ADD COLUMN "reminder_fired_at" TIMESTAMP(3),
  ADD COLUMN "reminder_dismissed_at" TIMESTAMP(3),
  ADD COLUMN "reminder_emailed_at" TIMESTAMP(3);

CREATE INDEX "turns_deadline_idx" ON "turns"("deadline");

CREATE TABLE "turn_tasks" (
  "id" TEXT NOT NULL,
  "turn_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "turn_tasks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "turn_tasks_turn_id_position_key" ON "turn_tasks"("turn_id", "position");
CREATE INDEX "turn_tasks_family_id_idx" ON "turn_tasks"("family_id");
ALTER TABLE "turn_tasks"
  ADD CONSTRAINT "turn_tasks_turn_id_fkey"
  FOREIGN KEY ("turn_id") REFERENCES "turns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_tasks"
  ADD CONSTRAINT "turn_tasks_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "turn_task_checks" (
  "id" TEXT NOT NULL,
  "turn_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "task_id" TEXT NOT NULL,
  "round_number" INTEGER NOT NULL,
  "person_id" TEXT NOT NULL,
  "done" BOOLEAN NOT NULL DEFAULT false,
  "checked_at" TIMESTAMP(3),
  "checked_by_person_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "turn_task_checks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "turn_task_checks_task_id_round_number_person_id_key"
  ON "turn_task_checks"("task_id", "round_number", "person_id");
CREATE INDEX "turn_task_checks_turn_id_round_number_idx" ON "turn_task_checks"("turn_id", "round_number");
CREATE INDEX "turn_task_checks_family_id_idx" ON "turn_task_checks"("family_id");
ALTER TABLE "turn_task_checks"
  ADD CONSTRAINT "turn_task_checks_turn_id_fkey"
  FOREIGN KEY ("turn_id") REFERENCES "turns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_task_checks"
  ADD CONSTRAINT "turn_task_checks_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_task_checks"
  ADD CONSTRAINT "turn_task_checks_task_id_fkey"
  FOREIGN KEY ("task_id") REFERENCES "turn_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_task_checks"
  ADD CONSTRAINT "turn_task_checks_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_task_checks"
  ADD CONSTRAINT "turn_task_checks_checked_by_person_id_fkey"
  FOREIGN KEY ("checked_by_person_id") REFERENCES "persons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "turn_comments" (
  "id" TEXT NOT NULL,
  "turn_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "author_person_id" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "notify_email" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "turn_comments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "turn_comments_turn_id_created_at_idx" ON "turn_comments"("turn_id", "created_at");
CREATE INDEX "turn_comments_family_id_idx" ON "turn_comments"("family_id");
ALTER TABLE "turn_comments"
  ADD CONSTRAINT "turn_comments_turn_id_fkey"
  FOREIGN KEY ("turn_id") REFERENCES "turns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_comments"
  ADD CONSTRAINT "turn_comments_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_comments"
  ADD CONSTRAINT "turn_comments_author_person_id_fkey"
  FOREIGN KEY ("author_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "turn_tasks" ("id", "turn_id", "family_id", "title", "position", "created_at")
SELECT
  'ttask_' || "turn_slots"."id",
  "turn_slots"."turn_id",
  "turn_slots"."family_id",
  "turn_slots"."name",
  "turn_slots"."position",
  "turn_slots"."created_at"
FROM "turn_slots"
INNER JOIN "turns" ON "turns"."id" = "turn_slots"."turn_id"
WHERE "turns"."kind" = 'responsibility';

INSERT INTO "turn_task_checks" (
  "id",
  "turn_id",
  "family_id",
  "task_id",
  "round_number",
  "person_id",
  "done",
  "checked_at",
  "checked_by_person_id",
  "created_at",
  "updated_at"
)
SELECT
  'tcheck_' || "turn_completions"."id",
  "turn_completions"."turn_id",
  "turn_completions"."family_id",
  'ttask_' || "turn_completions"."slot_id",
  "turn_completions"."round_number",
  "turn_completions"."person_id",
  "turn_completions"."done",
  "turn_completions"."checked_at",
  "turn_completions"."checked_by_person_id",
  "turn_completions"."created_at",
  "turn_completions"."updated_at"
FROM "turn_completions"
INNER JOIN "turns" ON "turns"."id" = "turn_completions"."turn_id"
WHERE "turns"."kind" = 'responsibility'
  AND "turn_completions"."slot_id" IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM "turn_tasks" WHERE "turn_tasks"."id" = 'ttask_' || "turn_completions"."slot_id"
  );

DELETE FROM "turn_slots"
WHERE "turn_id" IN (SELECT "id" FROM "turns" WHERE "kind" = 'responsibility');

CREATE TEMP TABLE "assignment_responsibility_map" (
  "assignment_id" TEXT PRIMARY KEY,
  "turn_id" TEXT NOT NULL,
  "slug" TEXT NOT NULL
);

INSERT INTO "assignment_responsibility_map" ("assignment_id", "turn_id", "slug")
SELECT
  "assignments"."id",
  'turn_asgn_' || "assignments"."id",
  COALESCE(
    NULLIF(
      TRIM(BOTH '-' FROM LOWER(REGEXP_REPLACE("assignments"."title", '[^a-zA-Z0-9]+', '-', 'g'))),
      ''
    ),
    'responsibility'
  )
FROM "assignments";

UPDATE "assignment_responsibility_map" AS mapped
SET "slug" = mapped."slug" || '-' || mapped."assignment_id"
WHERE EXISTS (
  SELECT 1
  FROM "turns"
  INNER JOIN "assignments" ON "assignments"."id" = mapped."assignment_id"
  WHERE "turns"."family_id" = "assignments"."family_id"
    AND "turns"."slug" = mapped."slug"
)
OR EXISTS (
  SELECT 1
  FROM "assignment_responsibility_map" AS other
  INNER JOIN "assignments" AS left_assignment ON left_assignment."id" = mapped."assignment_id"
  INNER JOIN "assignments" AS right_assignment ON right_assignment."id" = other."assignment_id"
  WHERE other."assignment_id" <> mapped."assignment_id"
    AND left_assignment."family_id" = right_assignment."family_id"
    AND other."slug" = mapped."slug"
);

INSERT INTO "turns" (
  "id",
  "family_id",
  "slug",
  "title",
  "description",
  "interval",
  "interval_label",
  "weekday",
  "next_date",
  "track_completion",
  "kind",
  "rotate",
  "deadline",
  "time_zone",
  "priority",
  "tags",
  "reminder_before_minutes",
  "reminder_fired_at",
  "reminder_dismissed_at",
  "reminder_emailed_at",
  "created_by_person_id",
  "queue_person_ids",
  "round_number",
  "created_at",
  "updated_at"
)
SELECT
  mapped."turn_id",
  "assignments"."family_id",
  mapped."slug",
  "assignments"."title",
  "assignments"."description",
  CASE
    WHEN "assignments"."recurring" AND "assignments"."recurrence_cadence" IN ('daily', 'weekly', 'monthly')
      THEN "assignments"."recurrence_cadence"
    ELSE 'weekly'
  END,
  '',
  "assignments"."recurrence_weekday",
  CASE WHEN "assignments"."deadline" IS NULL THEN NULL ELSE ("assignments"."deadline" AT TIME ZONE 'UTC')::date END,
  true,
  'responsibility',
  false,
  "assignments"."deadline",
  "assignments"."time_zone",
  "assignments"."priority",
  "assignments"."tags",
  "assignments"."reminder_before_minutes",
  "assignments"."reminder_fired_at",
  "assignments"."reminder_dismissed_at",
  "assignments"."reminder_emailed_at",
  "assignments"."assigned_by_person_id",
  ARRAY["assignments"."assigned_to_person_id"],
  1,
  "assignments"."created_at",
  "assignments"."updated_at"
FROM "assignments"
INNER JOIN "assignment_responsibility_map" AS mapped ON mapped."assignment_id" = "assignments"."id";

INSERT INTO "turn_participants" ("id", "turn_id", "family_id", "person_id", "position", "created_at")
SELECT
  'tpart_asgn_' || "assignments"."id",
  mapped."turn_id",
  "assignments"."family_id",
  "assignments"."assigned_to_person_id",
  0,
  "assignments"."created_at"
FROM "assignments"
INNER JOIN "assignment_responsibility_map" AS mapped ON mapped."assignment_id" = "assignments"."id";

INSERT INTO "turn_tasks" ("id", "turn_id", "family_id", "title", "position", "created_at")
SELECT
  'ttask_asgn_' || "assignments"."id",
  mapped."turn_id",
  "assignments"."family_id",
  "assignments"."title",
  0,
  "assignments"."created_at"
FROM "assignments"
INNER JOIN "assignment_responsibility_map" AS mapped ON mapped."assignment_id" = "assignments"."id";

INSERT INTO "turn_task_checks" (
  "id",
  "turn_id",
  "family_id",
  "task_id",
  "round_number",
  "person_id",
  "done",
  "checked_at",
  "checked_by_person_id",
  "created_at",
  "updated_at"
)
SELECT
  'tcheck_asgn_' || "assignments"."id",
  mapped."turn_id",
  "assignments"."family_id",
  'ttask_asgn_' || "assignments"."id",
  1,
  "assignments"."assigned_to_person_id",
  true,
  "assignments"."updated_at",
  "assignments"."assigned_to_person_id",
  "assignments"."updated_at",
  "assignments"."updated_at"
FROM "assignments"
INNER JOIN "assignment_responsibility_map" AS mapped ON mapped."assignment_id" = "assignments"."id"
WHERE "assignments"."status" = 'completed';

INSERT INTO "turn_comments" ("id", "turn_id", "family_id", "author_person_id", "body", "notify_email", "created_at")
SELECT
  'tcomm_' || "assignment_comments"."id",
  mapped."turn_id",
  "assignment_comments"."family_id",
  "assignment_comments"."author_person_id",
  "assignment_comments"."body",
  "assignment_comments"."notify_email",
  "assignment_comments"."created_at"
FROM "assignment_comments"
INNER JOIN "assignment_responsibility_map" AS mapped ON mapped."assignment_id" = "assignment_comments"."assignment_id";

DROP TABLE "assignment_responsibility_map";

ALTER TABLE "turn_tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "turn_tasks" FORCE ROW LEVEL SECURITY;
ALTER TABLE "turn_task_checks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "turn_task_checks" FORCE ROW LEVEL SECURITY;
ALTER TABLE "turn_comments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "turn_comments" FORCE ROW LEVEL SECURITY;

CREATE POLICY "turn_tasks_select" ON "turn_tasks"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_tasks_insert" ON "turn_tasks"
  FOR INSERT
  WITH CHECK (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_tasks_update" ON "turn_tasks"
  FOR UPDATE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  )
  WITH CHECK (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_tasks_delete" ON "turn_tasks"
  FOR DELETE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_task_checks_select" ON "turn_task_checks"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_task_checks_insert" ON "turn_task_checks"
  FOR INSERT
  WITH CHECK (
    app_person_in_family("person_id", "family_id")
    AND (
      "family_id" = app_current_family_id()
      OR app_user_in_family("family_id")
    )
  );

CREATE POLICY "turn_task_checks_update" ON "turn_task_checks"
  FOR UPDATE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  )
  WITH CHECK (
    app_person_in_family("person_id", "family_id")
  );

CREATE POLICY "turn_comments_select" ON "turn_comments"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_comments_insert" ON "turn_comments"
  FOR INSERT
  WITH CHECK (
    "author_person_id" = app_user_person_id()
    AND (
      "family_id" = app_current_family_id()
      OR app_user_in_family("family_id")
    )
  );

CREATE POLICY "turns_reminder_job_select" ON "turns"
  FOR SELECT
  USING (app_assignment_job());

CREATE POLICY "turns_reminder_job_update" ON "turns"
  FOR UPDATE
  USING (app_assignment_job())
  WITH CHECK (app_assignment_job());

CREATE POLICY "turn_participants_reminder_job_select" ON "turn_participants"
  FOR SELECT
  USING (app_assignment_job());

CREATE POLICY "turn_slots_reminder_job_select" ON "turn_slots"
  FOR SELECT
  USING (app_assignment_job());

CREATE POLICY "turn_tasks_reminder_job_select" ON "turn_tasks"
  FOR SELECT
  USING (app_assignment_job());

CREATE POLICY "turn_task_checks_reminder_job_select" ON "turn_task_checks"
  FOR SELECT
  USING (app_assignment_job());

CREATE POLICY "families_reminder_job_select" ON "families"
  FOR SELECT
  USING (app_assignment_job());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "turn_tasks" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "turn_task_checks" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "turn_comments" TO app_rls;
  END IF;
END
$$;
