-- Canvas host registry, per-member API/ICS connections, planner items, and school calendar events.

CREATE OR REPLACE FUNCTION app_canvas_job() RETURNS BOOLEAN AS $$
  SELECT current_setting('app.canvas_job', true) = '1';
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_app_admin() RETURNS BOOLEAN AS $$
  SELECT current_setting('app.app_admin', true) = '1';
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_canvas_visible_person(pid TEXT) RETURNS BOOLEAN AS $$
  SELECT pid = app_user_person_id()
    OR EXISTS (
      SELECT 1
      FROM "family_memberships" parent_fm
      JOIN "family_memberships" child_fm
        ON child_fm."family_id" = parent_fm."family_id"
      WHERE parent_fm."person_id" = app_user_person_id()
        AND child_fm."person_id" = pid
        AND parent_fm."kinship" IN ('mother', 'father', 'parent', 'guardian', 'step_parent', 'spouse', 'partner', 'other')
        AND parent_fm."access_role" IN ('owner', 'editor')
        AND child_fm."kinship" IN ('child', 'son', 'daughter')
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE TABLE "canvas_hosts" (
  "id" TEXT NOT NULL,
  "host" TEXT NOT NULL,
  "display_name" TEXT NOT NULL DEFAULT '',
  "client_id" TEXT NOT NULL,
  "client_secret_cipher" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "canvas_hosts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "canvas_hosts_host_key" ON "canvas_hosts"("host");

CREATE TABLE "canvas_connections" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "host_id" TEXT,
  "host" TEXT NOT NULL,
  "auth_method" TEXT NOT NULL,
  "canvas_user_id" TEXT NOT NULL,
  "canvas_user_name" TEXT NOT NULL DEFAULT '',
  "access_token_cipher" TEXT NOT NULL,
  "refresh_token_cipher" TEXT,
  "expires_at" TIMESTAMP(3),
  "scopes" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'connected',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "canvas_connections_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "canvas_connections_family_id_person_id_key" ON "canvas_connections"("family_id", "person_id");
CREATE INDEX "canvas_connections_family_id_idx" ON "canvas_connections"("family_id");
CREATE INDEX "canvas_connections_person_id_idx" ON "canvas_connections"("person_id");
CREATE INDEX "canvas_connections_host_id_idx" ON "canvas_connections"("host_id");
ALTER TABLE "canvas_connections"
  ADD CONSTRAINT "canvas_connections_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "canvas_connections"
  ADD CONSTRAINT "canvas_connections_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "canvas_connections"
  ADD CONSTRAINT "canvas_connections_host_id_fkey"
  FOREIGN KEY ("host_id") REFERENCES "canvas_hosts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "canvas_planner_items" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "connection_id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "canvas_item_key" TEXT NOT NULL,
  "title" TEXT NOT NULL DEFAULT '',
  "course_name" TEXT NOT NULL DEFAULT '',
  "plannable_type" TEXT NOT NULL DEFAULT '',
  "due_at" TIMESTAMP(3),
  "html_url" TEXT NOT NULL DEFAULT '',
  "submitted" BOOLEAN NOT NULL DEFAULT false,
  "missing" BOOLEAN NOT NULL DEFAULT false,
  "late" BOOLEAN NOT NULL DEFAULT false,
  "graded" BOOLEAN NOT NULL DEFAULT false,
  "complete" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "canvas_planner_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "canvas_planner_items_connection_id_canvas_item_key_key"
  ON "canvas_planner_items"("connection_id", "canvas_item_key");
CREATE INDEX "canvas_planner_items_family_id_due_at_idx" ON "canvas_planner_items"("family_id", "due_at");
CREATE INDEX "canvas_planner_items_person_id_idx" ON "canvas_planner_items"("person_id");
ALTER TABLE "canvas_planner_items"
  ADD CONSTRAINT "canvas_planner_items_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "canvas_planner_items"
  ADD CONSTRAINT "canvas_planner_items_connection_id_fkey"
  FOREIGN KEY ("connection_id") REFERENCES "canvas_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "canvas_calendar_feeds" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "host" TEXT NOT NULL,
  "feed_url_cipher" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'connected',
  "last_synced_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "canvas_calendar_feeds_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "canvas_calendar_feeds_family_id_person_id_key" ON "canvas_calendar_feeds"("family_id", "person_id");
CREATE INDEX "canvas_calendar_feeds_family_id_idx" ON "canvas_calendar_feeds"("family_id");
CREATE INDEX "canvas_calendar_feeds_person_id_idx" ON "canvas_calendar_feeds"("person_id");
ALTER TABLE "canvas_calendar_feeds"
  ADD CONSTRAINT "canvas_calendar_feeds_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "canvas_calendar_feeds"
  ADD CONSTRAINT "canvas_calendar_feeds_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "canvas_calendar_events" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "feed_id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "uid" TEXT NOT NULL,
  "title" TEXT NOT NULL DEFAULT '',
  "description" TEXT NOT NULL DEFAULT '',
  "location" TEXT NOT NULL DEFAULT '',
  "starts_at" TIMESTAMP(3) NOT NULL,
  "ends_at" TIMESTAMP(3) NOT NULL,
  "all_day" BOOLEAN NOT NULL DEFAULT false,
  "html_url" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "canvas_calendar_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "canvas_calendar_events_feed_id_uid_key" ON "canvas_calendar_events"("feed_id", "uid");
CREATE INDEX "canvas_calendar_events_family_id_starts_at_idx" ON "canvas_calendar_events"("family_id", "starts_at");
CREATE INDEX "canvas_calendar_events_person_id_idx" ON "canvas_calendar_events"("person_id");
ALTER TABLE "canvas_calendar_events"
  ADD CONSTRAINT "canvas_calendar_events_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "canvas_calendar_events"
  ADD CONSTRAINT "canvas_calendar_events_feed_id_fkey"
  FOREIGN KEY ("feed_id") REFERENCES "canvas_calendar_feeds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "canvas_hosts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "canvas_hosts" FORCE ROW LEVEL SECURITY;
ALTER TABLE "canvas_connections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "canvas_connections" FORCE ROW LEVEL SECURITY;
ALTER TABLE "canvas_planner_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "canvas_planner_items" FORCE ROW LEVEL SECURITY;
ALTER TABLE "canvas_calendar_feeds" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "canvas_calendar_feeds" FORCE ROW LEVEL SECURITY;
ALTER TABLE "canvas_calendar_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "canvas_calendar_events" FORCE ROW LEVEL SECURITY;

CREATE POLICY "canvas_hosts_select" ON "canvas_hosts"
  FOR SELECT
  USING (app_canvas_job() OR app_app_admin());

CREATE POLICY "canvas_hosts_insert" ON "canvas_hosts"
  FOR INSERT
  WITH CHECK (app_app_admin());

CREATE POLICY "canvas_hosts_update" ON "canvas_hosts"
  FOR UPDATE
  USING (app_app_admin())
  WITH CHECK (app_app_admin());

CREATE POLICY "canvas_hosts_delete" ON "canvas_hosts"
  FOR DELETE
  USING (app_app_admin());

CREATE POLICY "canvas_connections_select" ON "canvas_connections"
  FOR SELECT
  USING (
    app_canvas_job()
    OR app_canvas_visible_person("person_id")
  );

CREATE POLICY "canvas_connections_insert" ON "canvas_connections"
  FOR INSERT
  WITH CHECK (
    app_canvas_job()
    OR (
      "person_id" = app_user_person_id()
      AND app_person_in_family("person_id", "family_id")
    )
  );

CREATE POLICY "canvas_connections_update" ON "canvas_connections"
  FOR UPDATE
  USING (app_canvas_job() OR "person_id" = app_user_person_id())
  WITH CHECK (app_canvas_job() OR "person_id" = app_user_person_id());

CREATE POLICY "canvas_connections_delete" ON "canvas_connections"
  FOR DELETE
  USING (app_canvas_job() OR "person_id" = app_user_person_id());

CREATE POLICY "canvas_planner_items_select" ON "canvas_planner_items"
  FOR SELECT
  USING (app_canvas_job() OR app_canvas_visible_person("person_id"));

CREATE POLICY "canvas_planner_items_insert" ON "canvas_planner_items"
  FOR INSERT
  WITH CHECK (app_canvas_job() OR "person_id" = app_user_person_id());

CREATE POLICY "canvas_planner_items_update" ON "canvas_planner_items"
  FOR UPDATE
  USING (app_canvas_job() OR "person_id" = app_user_person_id())
  WITH CHECK (app_canvas_job() OR "person_id" = app_user_person_id());

CREATE POLICY "canvas_planner_items_delete" ON "canvas_planner_items"
  FOR DELETE
  USING (app_canvas_job() OR "person_id" = app_user_person_id());

CREATE POLICY "canvas_calendar_feeds_select" ON "canvas_calendar_feeds"
  FOR SELECT
  USING (app_canvas_job() OR app_canvas_visible_person("person_id"));

CREATE POLICY "canvas_calendar_feeds_insert" ON "canvas_calendar_feeds"
  FOR INSERT
  WITH CHECK (
    app_canvas_job()
    OR (
      "person_id" = app_user_person_id()
      AND app_person_in_family("person_id", "family_id")
    )
  );

CREATE POLICY "canvas_calendar_feeds_update" ON "canvas_calendar_feeds"
  FOR UPDATE
  USING (app_canvas_job() OR "person_id" = app_user_person_id())
  WITH CHECK (app_canvas_job() OR "person_id" = app_user_person_id());

CREATE POLICY "canvas_calendar_feeds_delete" ON "canvas_calendar_feeds"
  FOR DELETE
  USING (app_canvas_job() OR "person_id" = app_user_person_id());

CREATE POLICY "canvas_calendar_events_select" ON "canvas_calendar_events"
  FOR SELECT
  USING (app_canvas_job() OR app_canvas_visible_person("person_id"));

CREATE POLICY "canvas_calendar_events_insert" ON "canvas_calendar_events"
  FOR INSERT
  WITH CHECK (app_canvas_job() OR "person_id" = app_user_person_id());

CREATE POLICY "canvas_calendar_events_update" ON "canvas_calendar_events"
  FOR UPDATE
  USING (app_canvas_job() OR "person_id" = app_user_person_id())
  WITH CHECK (app_canvas_job() OR "person_id" = app_user_person_id());

CREATE POLICY "canvas_calendar_events_delete" ON "canvas_calendar_events"
  FOR DELETE
  USING (app_canvas_job() OR "person_id" = app_user_person_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT EXECUTE ON FUNCTION app_canvas_job() TO app_rls;
    GRANT EXECUTE ON FUNCTION app_app_admin() TO app_rls;
    GRANT EXECUTE ON FUNCTION app_canvas_visible_person(TEXT) TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "canvas_hosts" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "canvas_connections" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "canvas_planner_items" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "canvas_calendar_feeds" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "canvas_calendar_events" TO app_rls;
  END IF;
END
$$;
