-- Yahtzee score cards, host and self-score modes, and long-term member scores.

ALTER TABLE "games" DROP CONSTRAINT "games_game_type_check";
ALTER TABLE "games" DROP CONSTRAINT "games_phase_check";
ALTER TABLE "games" ADD COLUMN "yahtzee_mode" TEXT NOT NULL DEFAULT '';
ALTER TABLE "games" ADD COLUMN "yahtzee_scores" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "games" ADD COLUMN "yahtzee_roster" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "games"
  ADD CONSTRAINT "games_game_type_check" CHECK ("game_type" IN ('mindreader', 'know-me', 'fitword', 'yahtzee'));
ALTER TABLE "games"
  ADD CONSTRAINT "games_phase_check" CHECK ("phase" IN ('lobby', 'clue', 'write', 'answer', 'prepare', 'guess', 'vote', 'judge', 'identify', 'reveal', 'playing', 'finished'));
ALTER TABLE "games"
  ADD CONSTRAINT "games_yahtzee_mode_check" CHECK ("yahtzee_mode" IN ('', 'host', 'players'));

CREATE TABLE "yahtzee_member_scores" (
  "id" TEXT NOT NULL,
  "game_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "display_name" TEXT NOT NULL,
  "score" INTEGER NOT NULL,
  "placement" INTEGER NOT NULL,
  "won" BOOLEAN NOT NULL DEFAULT false,
  "player_count" INTEGER NOT NULL,
  "played_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "yahtzee_member_scores_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "yahtzee_member_scores_game_id_person_id_key" ON "yahtzee_member_scores"("game_id", "person_id");
CREATE INDEX "yahtzee_member_scores_family_id_played_at_idx" ON "yahtzee_member_scores"("family_id", "played_at");
CREATE INDEX "yahtzee_member_scores_person_id_played_at_idx" ON "yahtzee_member_scores"("person_id", "played_at");
ALTER TABLE "yahtzee_member_scores"
  ADD CONSTRAINT "yahtzee_member_scores_game_id_fkey"
  FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "yahtzee_member_scores"
  ADD CONSTRAINT "yahtzee_member_scores_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "yahtzee_member_scores"
  ADD CONSTRAINT "yahtzee_member_scores_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "yahtzee_member_scores" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "yahtzee_member_scores" FORCE ROW LEVEL SECURITY;

CREATE POLICY "yahtzee_member_scores_select" ON "yahtzee_member_scores"
  FOR SELECT
  USING (
    app_user_in_family("family_id")
    OR EXISTS (
      SELECT 1 FROM "games" g
      WHERE g."id" = "yahtzee_member_scores"."game_id"
        AND g."code_hash" = app_game_code_hash()
    )
  );

CREATE POLICY "yahtzee_member_scores_insert" ON "yahtzee_member_scores"
  FOR INSERT
  WITH CHECK (
    app_user_in_family("family_id")
    OR EXISTS (
      SELECT 1 FROM "games" g
      WHERE g."id" = "yahtzee_member_scores"."game_id"
        AND g."code_hash" = app_game_code_hash()
    )
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "yahtzee_member_scores" TO app_rls;
  END IF;
END
$$;
