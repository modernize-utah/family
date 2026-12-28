-- Optional Google Calendar connections, shared family calendar, and synced events.

CREATE OR REPLACE FUNCTION app_calendar_job() RETURNS BOOLEAN AS $$
  SELECT current_setting('app.calendar_job', true) = '1';
$$ LANGUAGE sql STABLE;

CREATE TABLE "google_calendar_connections" (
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
  CONSTRAINT "google_calendar_connections_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "google_calendar_connections_family_id_person_id_key"
  ON "google_calendar_connections"("family_id", "person_id");
CREATE INDEX "google_calendar_connections_family_id_idx" ON "google_calendar_connections"("family_id");
CREATE INDEX "google_calendar_connections_person_id_idx" ON "google_calendar_connections"("person_id");
ALTER TABLE "google_calendar_connections"
  ADD CONSTRAINT "google_calendar_connections_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "google_calendar_connections"
  ADD CONSTRAINT "google_calendar_connections_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "google_calendar_sources" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "connection_id" TEXT NOT NULL,
  "google_calendar_id" TEXT NOT NULL,
  "summary" TEXT NOT NULL DEFAULT '',
  "time_zone" TEXT NOT NULL DEFAULT 'UTC',
  "role" TEXT NOT NULL DEFAULT 'personal',
  "selected" BOOLEAN NOT NULL DEFAULT false,
  "writable" BOOLEAN NOT NULL DEFAULT false,
  "sync_token" TEXT,
  "watch_channel_id" TEXT,
  "watch_resource_id" TEXT,
  "watch_expires_at" TIMESTAMP(3),
  "watch_token" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "google_calendar_sources_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "google_calendar_sources_connection_id_google_calendar_id_key"
  ON "google_calendar_sources"("connection_id", "google_calendar_id");
CREATE INDEX "google_calendar_sources_family_id_idx" ON "google_calendar_sources"("family_id");
CREATE INDEX "google_calendar_sources_watch_channel_id_idx" ON "google_calendar_sources"("watch_channel_id");
ALTER TABLE "google_calendar_sources"
  ADD CONSTRAINT "google_calendar_sources_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "google_calendar_sources"
  ADD CONSTRAINT "google_calendar_sources_connection_id_fkey"
  FOREIGN KEY ("connection_id") REFERENCES "google_calendar_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "family_calendar_settings" (
  "family_id" TEXT NOT NULL,
  "source_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "family_calendar_settings_pkey" PRIMARY KEY ("family_id")
);

CREATE UNIQUE INDEX "family_calendar_settings_source_id_key" ON "family_calendar_settings"("source_id");
ALTER TABLE "family_calendar_settings"
  ADD CONSTRAINT "family_calendar_settings_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "family_calendar_settings"
  ADD CONSTRAINT "family_calendar_settings_source_id_fkey"
  FOREIGN KEY ("source_id") REFERENCES "google_calendar_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "calendar_events" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "source_id" TEXT NOT NULL,
  "google_event_id" TEXT NOT NULL,
  "google_recurring_event_id" TEXT,
  "etag" TEXT NOT NULL DEFAULT '',
  "title" TEXT NOT NULL DEFAULT '',
  "description" TEXT NOT NULL DEFAULT '',
  "location" TEXT NOT NULL DEFAULT '',
  "starts_at" TIMESTAMP(3) NOT NULL,
  "ends_at" TIMESTAMP(3) NOT NULL,
  "all_day" BOOLEAN NOT NULL DEFAULT false,
  "time_zone" TEXT NOT NULL DEFAULT 'UTC',
  "visibility" TEXT NOT NULL DEFAULT 'default',
  "status" TEXT NOT NULL DEFAULT 'confirmed',
  "created_by_person_id" TEXT,
  "destination" TEXT NOT NULL DEFAULT 'personal',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "calendar_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "calendar_events_source_id_google_event_id_key"
  ON "calendar_events"("source_id", "google_event_id");
CREATE INDEX "calendar_events_family_id_starts_at_idx" ON "calendar_events"("family_id", "starts_at");
CREATE INDEX "calendar_events_source_id_idx" ON "calendar_events"("source_id");
ALTER TABLE "calendar_events"
  ADD CONSTRAINT "calendar_events_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "calendar_events"
  ADD CONSTRAINT "calendar_events_source_id_fkey"
  FOREIGN KEY ("source_id") REFERENCES "google_calendar_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "calendar_events"
  ADD CONSTRAINT "calendar_events_created_by_person_id_fkey"
  FOREIGN KEY ("created_by_person_id") REFERENCES "persons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "google_calendar_connections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "google_calendar_connections" FORCE ROW LEVEL SECURITY;
ALTER TABLE "google_calendar_sources" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "google_calendar_sources" FORCE ROW LEVEL SECURITY;
ALTER TABLE "family_calendar_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "family_calendar_settings" FORCE ROW LEVEL SECURITY;
ALTER TABLE "calendar_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "calendar_events" FORCE ROW LEVEL SECURITY;

CREATE POLICY "google_calendar_connections_select" ON "google_calendar_connections"
  FOR SELECT
  USING (
    app_calendar_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "google_calendar_connections_insert" ON "google_calendar_connections"
  FOR INSERT
  WITH CHECK (
    app_calendar_job()
    OR (
      "person_id" = app_user_person_id()
      AND app_person_in_family("person_id", "family_id")
      AND (
        "family_id" = app_current_family_id()
        OR app_user_in_family("family_id")
      )
    )
  );

CREATE POLICY "google_calendar_connections_update" ON "google_calendar_connections"
  FOR UPDATE
  USING (
    app_calendar_job()
    OR "person_id" = app_user_person_id()
  )
  WITH CHECK (
    app_calendar_job()
    OR "person_id" = app_user_person_id()
  );

CREATE POLICY "google_calendar_connections_delete" ON "google_calendar_connections"
  FOR DELETE
  USING (
    app_calendar_job()
    OR "person_id" = app_user_person_id()
  );

CREATE POLICY "google_calendar_sources_select" ON "google_calendar_sources"
  FOR SELECT
  USING (
    app_calendar_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "google_calendar_sources_insert" ON "google_calendar_sources"
  FOR INSERT
  WITH CHECK (
    app_calendar_job()
    OR (
      "family_id" = app_current_family_id()
      OR app_user_in_family("family_id")
    )
  );

CREATE POLICY "google_calendar_sources_update" ON "google_calendar_sources"
  FOR UPDATE
  USING (
    app_calendar_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  )
  WITH CHECK (
    app_calendar_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "google_calendar_sources_delete" ON "google_calendar_sources"
  FOR DELETE
  USING (
    app_calendar_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "family_calendar_settings_select" ON "family_calendar_settings"
  FOR SELECT
  USING (
    app_calendar_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "family_calendar_settings_insert" ON "family_calendar_settings"
  FOR INSERT
  WITH CHECK (
    app_calendar_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "family_calendar_settings_update" ON "family_calendar_settings"
  FOR UPDATE
  USING (
    app_calendar_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  )
  WITH CHECK (
    app_calendar_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "family_calendar_settings_delete" ON "family_calendar_settings"
  FOR DELETE
  USING (
    app_calendar_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "calendar_events_select" ON "calendar_events"
  FOR SELECT
  USING (
    app_calendar_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "calendar_events_insert" ON "calendar_events"
  FOR INSERT
  WITH CHECK (
    app_calendar_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "calendar_events_update" ON "calendar_events"
  FOR UPDATE
  USING (
    app_calendar_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  )
  WITH CHECK (
    app_calendar_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "calendar_events_delete" ON "calendar_events"
  FOR DELETE
  USING (
    app_calendar_job()
    OR "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT EXECUTE ON FUNCTION app_calendar_job() TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "google_calendar_connections" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "google_calendar_sources" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "family_calendar_settings" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "calendar_events" TO app_rls;
  END IF;
END
$$;
