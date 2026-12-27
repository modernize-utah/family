-- Family assignments, comments, status history, recurrence, and reminder alerts.

CREATE OR REPLACE FUNCTION app_assignment_job() RETURNS BOOLEAN AS $$
  SELECT current_setting('app.assignment_job', true) = '1';
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_person_in_family(pid TEXT, fid TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "family_memberships"
    WHERE "person_id" = pid
      AND "family_id" = fid
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE TABLE "assignments" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "deadline" TIMESTAMP(3),
  "time_zone" TEXT NOT NULL DEFAULT 'UTC',
  "assigned_to_person_id" TEXT NOT NULL,
  "assigned_by_person_id" TEXT NOT NULL,
  "type" TEXT NOT NULL DEFAULT 'action',
  "status" TEXT NOT NULL DEFAULT 'unseen',
  "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "priority" TEXT NOT NULL DEFAULT 'Normal',
  "recurring" BOOLEAN NOT NULL DEFAULT false,
  "recurrence_cadence" TEXT NOT NULL DEFAULT '',
  "recurrence_weekday" INTEGER,
  "recurrence_time" TEXT NOT NULL DEFAULT '',
  "reminder_before_minutes" INTEGER,
  "reminder_fired_at" TIMESTAMP(3),
  "reminder_dismissed_at" TIMESTAMP(3),
  "reminder_emailed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "assignments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "assignments_family_id_idx" ON "assignments"("family_id");
CREATE INDEX "assignments_assigned_to_person_id_idx" ON "assignments"("assigned_to_person_id");
CREATE INDEX "assignments_assigned_by_person_id_idx" ON "assignments"("assigned_by_person_id");
CREATE INDEX "assignments_deadline_idx" ON "assignments"("deadline");
ALTER TABLE "assignments"
  ADD CONSTRAINT "assignments_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assignments"
  ADD CONSTRAINT "assignments_assigned_to_person_id_fkey"
  FOREIGN KEY ("assigned_to_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assignments"
  ADD CONSTRAINT "assignments_assigned_by_person_id_fkey"
  FOREIGN KEY ("assigned_by_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "assignment_comments" (
  "id" TEXT NOT NULL,
  "assignment_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "author_person_id" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "notify_email" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "assignment_comments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "assignment_comments_assignment_id_created_at_idx" ON "assignment_comments"("assignment_id", "created_at");
CREATE INDEX "assignment_comments_family_id_idx" ON "assignment_comments"("family_id");
ALTER TABLE "assignment_comments"
  ADD CONSTRAINT "assignment_comments_assignment_id_fkey"
  FOREIGN KEY ("assignment_id") REFERENCES "assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assignment_comments"
  ADD CONSTRAINT "assignment_comments_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assignment_comments"
  ADD CONSTRAINT "assignment_comments_author_person_id_fkey"
  FOREIGN KEY ("author_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "assignment_status_events" (
  "id" TEXT NOT NULL,
  "assignment_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "from_status" TEXT NOT NULL,
  "to_status" TEXT NOT NULL,
  "changed_by_person_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "assignment_status_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "assignment_status_events_assignment_id_created_at_idx" ON "assignment_status_events"("assignment_id", "created_at");
CREATE INDEX "assignment_status_events_family_id_idx" ON "assignment_status_events"("family_id");
ALTER TABLE "assignment_status_events"
  ADD CONSTRAINT "assignment_status_events_assignment_id_fkey"
  FOREIGN KEY ("assignment_id") REFERENCES "assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assignment_status_events"
  ADD CONSTRAINT "assignment_status_events_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assignment_status_events"
  ADD CONSTRAINT "assignment_status_events_changed_by_person_id_fkey"
  FOREIGN KEY ("changed_by_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION app_assignment_visible(aid TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "assignments" a
    WHERE a."id" = aid
      AND (
        app_assignment_job()
        OR (
          (
            a."assigned_to_person_id" = app_user_person_id()
            OR a."assigned_by_person_id" = app_user_person_id()
          )
          AND (
            a."family_id" = app_current_family_id()
            OR app_user_in_family(a."family_id")
          )
        )
      )
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

ALTER TABLE "assignments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assignments" FORCE ROW LEVEL SECURITY;
ALTER TABLE "assignment_comments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assignment_comments" FORCE ROW LEVEL SECURITY;
ALTER TABLE "assignment_status_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assignment_status_events" FORCE ROW LEVEL SECURITY;

CREATE POLICY "assignments_select" ON "assignments"
  FOR SELECT
  USING (
    app_assignment_job()
    OR (
      (
        "assigned_to_person_id" = app_user_person_id()
        OR "assigned_by_person_id" = app_user_person_id()
      )
      AND (
        "family_id" = app_current_family_id()
        OR app_user_in_family("family_id")
      )
    )
  );

CREATE POLICY "assignments_insert" ON "assignments"
  FOR INSERT
  WITH CHECK (
    "assigned_by_person_id" = app_user_person_id()
    AND app_person_in_family("assigned_by_person_id", "family_id")
    AND app_person_in_family("assigned_to_person_id", "family_id")
    AND (
      "family_id" = app_current_family_id()
      OR app_user_in_family("family_id")
    )
  );

CREATE POLICY "assignments_update" ON "assignments"
  FOR UPDATE
  USING (
    app_assignment_job()
    OR (
      (
        "assigned_to_person_id" = app_user_person_id()
        OR "assigned_by_person_id" = app_user_person_id()
      )
      AND (
        "family_id" = app_current_family_id()
        OR app_user_in_family("family_id")
      )
    )
  )
  WITH CHECK (
    app_assignment_job()
    OR (
      (
        "assigned_to_person_id" = app_user_person_id()
        OR "assigned_by_person_id" = app_user_person_id()
      )
      AND app_person_in_family("assigned_to_person_id", "family_id")
      AND app_person_in_family("assigned_by_person_id", "family_id")
    )
  );

CREATE POLICY "assignment_comments_select" ON "assignment_comments"
  FOR SELECT
  USING (app_assignment_visible("assignment_id"));

CREATE POLICY "assignment_comments_insert" ON "assignment_comments"
  FOR INSERT
  WITH CHECK (
    "author_person_id" = app_user_person_id()
    AND app_assignment_visible("assignment_id")
  );

CREATE POLICY "assignment_status_events_select" ON "assignment_status_events"
  FOR SELECT
  USING (app_assignment_visible("assignment_id"));

CREATE POLICY "assignment_status_events_insert" ON "assignment_status_events"
  FOR INSERT
  WITH CHECK (
    "changed_by_person_id" = app_user_person_id()
    AND app_assignment_visible("assignment_id")
  );

CREATE POLICY "persons_assignment_job" ON "persons"
  FOR SELECT
  USING (app_assignment_job());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "assignments" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "assignment_comments" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "assignment_status_events" TO app_rls;
    GRANT EXECUTE ON FUNCTION app_assignment_job() TO app_rls;
    GRANT EXECUTE ON FUNCTION app_person_in_family(TEXT, TEXT) TO app_rls;
    GRANT EXECUTE ON FUNCTION app_assignment_visible(TEXT) TO app_rls;
  END IF;
END
$$;
