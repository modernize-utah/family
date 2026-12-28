-- Configurable family Turns: rotations, optional slots, skip queue, and completion history.

CREATE TABLE "turns" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "interval" TEXT NOT NULL DEFAULT 'weekly',
  "interval_label" TEXT NOT NULL DEFAULT '',
  "weekday" INTEGER,
  "next_date" DATE,
  "track_completion" BOOLEAN NOT NULL DEFAULT false,
  "created_by_person_id" TEXT NOT NULL,
  "queue_person_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "round_number" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "turns_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "turns_family_id_slug_key" ON "turns"("family_id", "slug");
CREATE INDEX "turns_family_id_idx" ON "turns"("family_id");
CREATE INDEX "turns_created_by_person_id_idx" ON "turns"("created_by_person_id");
ALTER TABLE "turns"
  ADD CONSTRAINT "turns_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turns"
  ADD CONSTRAINT "turns_created_by_person_id_fkey"
  FOREIGN KEY ("created_by_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "turn_participants" (
  "id" TEXT NOT NULL,
  "turn_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "turn_participants_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "turn_participants_turn_id_person_id_key" ON "turn_participants"("turn_id", "person_id");
CREATE UNIQUE INDEX "turn_participants_turn_id_position_key" ON "turn_participants"("turn_id", "position");
CREATE INDEX "turn_participants_family_id_idx" ON "turn_participants"("family_id");
CREATE INDEX "turn_participants_person_id_idx" ON "turn_participants"("person_id");
ALTER TABLE "turn_participants"
  ADD CONSTRAINT "turn_participants_turn_id_fkey"
  FOREIGN KEY ("turn_id") REFERENCES "turns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_participants"
  ADD CONSTRAINT "turn_participants_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_participants"
  ADD CONSTRAINT "turn_participants_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "turn_slots" (
  "id" TEXT NOT NULL,
  "turn_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "turn_slots_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "turn_slots_turn_id_position_key" ON "turn_slots"("turn_id", "position");
CREATE INDEX "turn_slots_family_id_idx" ON "turn_slots"("family_id");
ALTER TABLE "turn_slots"
  ADD CONSTRAINT "turn_slots_turn_id_fkey"
  FOREIGN KEY ("turn_id") REFERENCES "turns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_slots"
  ADD CONSTRAINT "turn_slots_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "turn_completions" (
  "id" TEXT NOT NULL,
  "turn_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "slot_id" TEXT,
  "round_number" INTEGER NOT NULL,
  "person_id" TEXT NOT NULL,
  "done" BOOLEAN NOT NULL DEFAULT false,
  "completed_on" DATE,
  "checked_by_person_id" TEXT,
  "recorded_by_person_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "turn_completions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "turn_completions_turn_id_round_number_idx" ON "turn_completions"("turn_id", "round_number");
CREATE INDEX "turn_completions_family_id_idx" ON "turn_completions"("family_id");
ALTER TABLE "turn_completions"
  ADD CONSTRAINT "turn_completions_turn_id_fkey"
  FOREIGN KEY ("turn_id") REFERENCES "turns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_completions"
  ADD CONSTRAINT "turn_completions_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_completions"
  ADD CONSTRAINT "turn_completions_slot_id_fkey"
  FOREIGN KEY ("slot_id") REFERENCES "turn_slots"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "turn_completions"
  ADD CONSTRAINT "turn_completions_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_completions"
  ADD CONSTRAINT "turn_completions_checked_by_person_id_fkey"
  FOREIGN KEY ("checked_by_person_id") REFERENCES "persons"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "turn_completions"
  ADD CONSTRAINT "turn_completions_recorded_by_person_id_fkey"
  FOREIGN KEY ("recorded_by_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "turn_events" (
  "id" TEXT NOT NULL,
  "turn_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "actor_person_id" TEXT NOT NULL,
  "person_id" TEXT,
  "round_number" INTEGER NOT NULL,
  "detail" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "turn_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "turn_events_turn_id_created_at_idx" ON "turn_events"("turn_id", "created_at");
CREATE INDEX "turn_events_family_id_idx" ON "turn_events"("family_id");
ALTER TABLE "turn_events"
  ADD CONSTRAINT "turn_events_turn_id_fkey"
  FOREIGN KEY ("turn_id") REFERENCES "turns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_events"
  ADD CONSTRAINT "turn_events_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turn_events"
  ADD CONSTRAINT "turn_events_actor_person_id_fkey"
  FOREIGN KEY ("actor_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "turns" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "turns" FORCE ROW LEVEL SECURITY;
ALTER TABLE "turn_participants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "turn_participants" FORCE ROW LEVEL SECURITY;
ALTER TABLE "turn_slots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "turn_slots" FORCE ROW LEVEL SECURITY;
ALTER TABLE "turn_completions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "turn_completions" FORCE ROW LEVEL SECURITY;
ALTER TABLE "turn_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "turn_events" FORCE ROW LEVEL SECURITY;

CREATE POLICY "turns_select" ON "turns"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turns_insert" ON "turns"
  FOR INSERT
  WITH CHECK (
    "created_by_person_id" = app_user_person_id()
    AND app_person_in_family("created_by_person_id", "family_id")
    AND (
      "family_id" = app_current_family_id()
      OR app_user_in_family("family_id")
    )
  );

CREATE POLICY "turns_update" ON "turns"
  FOR UPDATE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  )
  WITH CHECK (
    app_person_in_family("created_by_person_id", "family_id")
    AND (
      "family_id" = app_current_family_id()
      OR app_user_in_family("family_id")
    )
  );

CREATE POLICY "turns_delete" ON "turns"
  FOR DELETE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_participants_select" ON "turn_participants"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_participants_insert" ON "turn_participants"
  FOR INSERT
  WITH CHECK (
    app_person_in_family("person_id", "family_id")
    AND (
      "family_id" = app_current_family_id()
      OR app_user_in_family("family_id")
    )
  );

CREATE POLICY "turn_participants_update" ON "turn_participants"
  FOR UPDATE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  )
  WITH CHECK (
    app_person_in_family("person_id", "family_id")
  );

CREATE POLICY "turn_participants_delete" ON "turn_participants"
  FOR DELETE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_slots_select" ON "turn_slots"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_slots_insert" ON "turn_slots"
  FOR INSERT
  WITH CHECK (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_slots_update" ON "turn_slots"
  FOR UPDATE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  )
  WITH CHECK (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_slots_delete" ON "turn_slots"
  FOR DELETE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_completions_select" ON "turn_completions"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_completions_insert" ON "turn_completions"
  FOR INSERT
  WITH CHECK (
    "recorded_by_person_id" = app_user_person_id()
    AND app_person_in_family("person_id", "family_id")
    AND (
      "family_id" = app_current_family_id()
      OR app_user_in_family("family_id")
    )
  );

CREATE POLICY "turn_completions_update" ON "turn_completions"
  FOR UPDATE
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  )
  WITH CHECK (
    app_person_in_family("person_id", "family_id")
  );

CREATE POLICY "turn_events_select" ON "turn_events"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "turn_events_insert" ON "turn_events"
  FOR INSERT
  WITH CHECK (
    "actor_person_id" = app_user_person_id()
    AND (
      "family_id" = app_current_family_id()
      OR app_user_in_family("family_id")
    )
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "turns" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "turn_participants" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "turn_slots" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "turn_completions" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "turn_events" TO app_rls;
  END IF;
END
$$;
