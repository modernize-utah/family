-- Meal prep steps and needs for a day, and requests for a meal suggestion.

CREATE TABLE "meal_prep_items" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "date" DATE NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'prep',
  "title" TEXT NOT NULL,
  "due_date" DATE NOT NULL,
  "time" TEXT,
  "time_zone" TEXT NOT NULL DEFAULT 'UTC',
  "calendar_event_id" TEXT,
  "created_by_person_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "meal_prep_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "meal_prep_items_family_id_date_idx" ON "meal_prep_items"("family_id", "date");
CREATE INDEX "meal_prep_items_calendar_event_id_idx" ON "meal_prep_items"("calendar_event_id");

CREATE TABLE "meal_suggestion_requests" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "requested_by_person_id" TEXT NOT NULL,
  "requested_of_person_id" TEXT NOT NULL,
  "date" DATE,
  "note" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'open',
  "meal_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "meal_suggestion_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "meal_suggestion_requests_family_id_status_idx" ON "meal_suggestion_requests"("family_id", "status");
CREATE INDEX "meal_suggestion_requests_requested_of_person_id_idx" ON "meal_suggestion_requests"("requested_of_person_id");
CREATE INDEX "meal_suggestion_requests_meal_id_idx" ON "meal_suggestion_requests"("meal_id");

ALTER TABLE "meal_prep_items"
  ADD CONSTRAINT "meal_prep_items_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "meal_prep_items"
  ADD CONSTRAINT "meal_prep_items_calendar_event_id_fkey"
  FOREIGN KEY ("calendar_event_id") REFERENCES "calendar_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "meal_prep_items"
  ADD CONSTRAINT "meal_prep_items_created_by_person_id_fkey"
  FOREIGN KEY ("created_by_person_id") REFERENCES "persons"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "meal_suggestion_requests"
  ADD CONSTRAINT "meal_suggestion_requests_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "meal_suggestion_requests"
  ADD CONSTRAINT "meal_suggestion_requests_requested_by_person_id_fkey"
  FOREIGN KEY ("requested_by_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "meal_suggestion_requests"
  ADD CONSTRAINT "meal_suggestion_requests_requested_of_person_id_fkey"
  FOREIGN KEY ("requested_of_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "meal_suggestion_requests"
  ADD CONSTRAINT "meal_suggestion_requests_meal_id_fkey"
  FOREIGN KEY ("meal_id") REFERENCES "meals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "meal_prep_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "meal_prep_items" FORCE ROW LEVEL SECURITY;
CREATE POLICY "meal_prep_items_select" ON "meal_prep_items" FOR SELECT
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_prep_items_insert" ON "meal_prep_items" FOR INSERT
  WITH CHECK ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_prep_items_update" ON "meal_prep_items" FOR UPDATE
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"))
  WITH CHECK ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_prep_items_delete" ON "meal_prep_items" FOR DELETE
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));

ALTER TABLE "meal_suggestion_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "meal_suggestion_requests" FORCE ROW LEVEL SECURITY;
CREATE POLICY "meal_suggestion_requests_select" ON "meal_suggestion_requests" FOR SELECT
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_suggestion_requests_insert" ON "meal_suggestion_requests" FOR INSERT
  WITH CHECK ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_suggestion_requests_update" ON "meal_suggestion_requests" FOR UPDATE
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"))
  WITH CHECK ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_suggestion_requests_delete" ON "meal_suggestion_requests" FOR DELETE
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "meal_prep_items" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "meal_suggestion_requests" TO app_rls;
  END IF;
END
$$;
