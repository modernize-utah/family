-- Optional Google Tasks connections, per-member lists, and synced tasks.

CREATE OR REPLACE FUNCTION app_tasks_job() RETURNS BOOLEAN AS $$
  SELECT current_setting('app.tasks_job', true) = '1';
$$ LANGUAGE sql STABLE;

CREATE TABLE "google_tasks_connections" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "google_account_id" TEXT NOT NULL,
  "google_email" TEXT NOT NULL,
  "access_token_cipher" TEXT NOT NULL,
  "refresh_token_cipher" TEXT,
  "expires_at" TIMESTAMP(3),
  "scopes" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'connected',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "google_tasks_connections_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "google_tasks_connections_family_id_person_id_key"
  ON "google_tasks_connections"("family_id", "person_id");
CREATE INDEX "google_tasks_connections_family_id_idx" ON "google_tasks_connections"("family_id");
CREATE INDEX "google_tasks_connections_person_id_idx" ON "google_tasks_connections"("person_id");
ALTER TABLE "google_tasks_connections"
  ADD CONSTRAINT "google_tasks_connections_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "google_tasks_connections"
  ADD CONSTRAINT "google_tasks_connections_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "google_task_lists" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "connection_id" TEXT NOT NULL,
  "google_task_list_id" TEXT NOT NULL,
  "title" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "google_task_lists_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "google_task_lists_connection_id_google_task_list_id_key"
  ON "google_task_lists"("connection_id", "google_task_list_id");
CREATE INDEX "google_task_lists_family_id_idx" ON "google_task_lists"("family_id");
ALTER TABLE "google_task_lists"
  ADD CONSTRAINT "google_task_lists_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "google_task_lists"
  ADD CONSTRAINT "google_task_lists_connection_id_fkey"
  FOREIGN KEY ("connection_id") REFERENCES "google_tasks_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "google_tasks" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "list_id" TEXT NOT NULL,
  "google_task_id" TEXT NOT NULL,
  "title" TEXT NOT NULL DEFAULT '',
  "notes" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'needsAction',
  "due" DATE,
  "completed_at" TIMESTAMP(3),
  "parent_google_task_id" TEXT,
  "position" TEXT NOT NULL DEFAULT '',
  "hidden" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "google_tasks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "google_tasks_list_id_google_task_id_key"
  ON "google_tasks"("list_id", "google_task_id");
CREATE INDEX "google_tasks_family_id_idx" ON "google_tasks"("family_id");
CREATE INDEX "google_tasks_list_id_idx" ON "google_tasks"("list_id");
ALTER TABLE "google_tasks"
  ADD CONSTRAINT "google_tasks_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "google_tasks"
  ADD CONSTRAINT "google_tasks_list_id_fkey"
  FOREIGN KEY ("list_id") REFERENCES "google_task_lists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "google_tasks_connections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "google_tasks_connections" FORCE ROW LEVEL SECURITY;
ALTER TABLE "google_task_lists" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "google_task_lists" FORCE ROW LEVEL SECURITY;
ALTER TABLE "google_tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "google_tasks" FORCE ROW LEVEL SECURITY;

CREATE POLICY "google_tasks_connections_select" ON "google_tasks_connections"
  FOR SELECT
  USING (
    app_tasks_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "google_tasks_connections_insert" ON "google_tasks_connections"
  FOR INSERT
  WITH CHECK (
    app_tasks_job()
    OR (
      "person_id" = app_user_person_id()
      AND app_person_in_family("person_id", "family_id")
      AND (
        "family_id" = app_current_family_id()
        OR app_user_in_family("family_id")
      )
    )
  );

CREATE POLICY "google_tasks_connections_update" ON "google_tasks_connections"
  FOR UPDATE
  USING (
    app_tasks_job()
    OR "person_id" = app_user_person_id()
  )
  WITH CHECK (
    app_tasks_job()
    OR "person_id" = app_user_person_id()
  );

CREATE POLICY "google_tasks_connections_delete" ON "google_tasks_connections"
  FOR DELETE
  USING (
    app_tasks_job()
    OR "person_id" = app_user_person_id()
  );

CREATE POLICY "google_task_lists_select" ON "google_task_lists"
  FOR SELECT
  USING (
    app_tasks_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "google_task_lists_insert" ON "google_task_lists"
  FOR INSERT
  WITH CHECK (
    app_tasks_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "google_task_lists_update" ON "google_task_lists"
  FOR UPDATE
  USING (
    app_tasks_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  )
  WITH CHECK (
    app_tasks_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "google_task_lists_delete" ON "google_task_lists"
  FOR DELETE
  USING (
    app_tasks_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "google_tasks_select" ON "google_tasks"
  FOR SELECT
  USING (
    app_tasks_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "google_tasks_insert" ON "google_tasks"
  FOR INSERT
  WITH CHECK (
    app_tasks_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "google_tasks_update" ON "google_tasks"
  FOR UPDATE
  USING (
    app_tasks_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  )
  WITH CHECK (
    app_tasks_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "google_tasks_delete" ON "google_tasks"
  FOR DELETE
  USING (
    app_tasks_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT EXECUTE ON FUNCTION app_tasks_job() TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "google_tasks_connections" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "google_task_lists" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "google_tasks" TO app_rls;
  END IF;
END
$$;
