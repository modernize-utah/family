-- Parent dismissals for Ready for Check alerts.

CREATE TABLE "turn_ready_dismissals" (
  "id" TEXT NOT NULL,
  "turn_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "task_key" TEXT NOT NULL DEFAULT '',
  "person_id" TEXT NOT NULL,
  "round_number" INTEGER NOT NULL,
  "dismissed_by_person_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "turn_ready_dismissals_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "turn_ready_dismissals_alert_dismisser_key"
  ON "turn_ready_dismissals"("turn_id", "task_key", "person_id", "round_number", "dismissed_by_person_id");
CREATE INDEX "turn_ready_dismissals_family_id_idx" ON "turn_ready_dismissals"("family_id");
CREATE INDEX "turn_ready_dismissals_dismissed_by_person_id_idx" ON "turn_ready_dismissals"("dismissed_by_person_id");

ALTER TABLE "turn_ready_dismissals"
  ADD CONSTRAINT "turn_ready_dismissals_turn_id_fkey"
  FOREIGN KEY ("turn_id") REFERENCES "turns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_ready_dismissals"
  ADD CONSTRAINT "turn_ready_dismissals_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_ready_dismissals"
  ADD CONSTRAINT "turn_ready_dismissals_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_ready_dismissals"
  ADD CONSTRAINT "turn_ready_dismissals_dismissed_by_person_id_fkey"
  FOREIGN KEY ("dismissed_by_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "turn_ready_dismissals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "turn_ready_dismissals" FORCE ROW LEVEL SECURITY;

CREATE POLICY "turn_ready_dismissals_select" ON "turn_ready_dismissals"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_ready_dismissals_insert" ON "turn_ready_dismissals"
  FOR INSERT
  WITH CHECK (
    "dismissed_by_person_id" = app_user_person_id()
    AND app_person_in_family("person_id", "family_id")
    AND (
      "family_id" = app_current_family_id()
      OR app_user_in_family("family_id")
    )
  );

CREATE POLICY "turn_ready_dismissals_delete" ON "turn_ready_dismissals"
  FOR DELETE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "turn_ready_dismissals" TO app_rls;
  END IF;
END
$$;
