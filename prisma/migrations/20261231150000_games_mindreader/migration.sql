-- Family games, public Mindreader play, and long-term member scores.

CREATE TABLE "games" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "host_person_id" TEXT NOT NULL,
  "game_type" TEXT NOT NULL,
  "code_hash" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'lobby',
  "clue_seconds" INTEGER NOT NULL DEFAULT 300,
  "guess_seconds" INTEGER NOT NULL DEFAULT 30,
  "round" INTEGER NOT NULL DEFAULT 0,
  "phase" TEXT NOT NULL DEFAULT 'lobby',
  "phase_ends_at" TIMESTAMP(3),
  "version" INTEGER NOT NULL DEFAULT 1,
  "rematch_code" TEXT NOT NULL DEFAULT '',
  "scores_recorded" BOOLEAN NOT NULL DEFAULT false,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "games_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "games_game_type_check" CHECK ("game_type" IN ('mindreader')),
  CONSTRAINT "games_status_check" CHECK ("status" IN ('lobby', 'playing', 'finished', 'expired')),
  CONSTRAINT "games_phase_check" CHECK ("phase" IN ('lobby', 'clue', 'guess', 'reveal', 'finished')),
  CONSTRAINT "games_clue_seconds_check" CHECK ("clue_seconds" BETWEEN 30 AND 900),
  CONSTRAINT "games_guess_seconds_check" CHECK ("guess_seconds" BETWEEN 10 AND 120)
);

CREATE UNIQUE INDEX "games_code_hash_key" ON "games"("code_hash");
CREATE INDEX "games_family_id_created_at_idx" ON "games"("family_id", "created_at");
CREATE INDEX "games_expires_at_idx" ON "games"("expires_at");
ALTER TABLE "games"
  ADD CONSTRAINT "games_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "games"
  ADD CONSTRAINT "games_host_person_id_fkey"
  FOREIGN KEY ("host_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "game_players" (
  "id" TEXT NOT NULL,
  "game_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "person_id" TEXT,
  "display_name" TEXT NOT NULL,
  "token_hash" TEXT NOT NULL,
  "is_host" BOOLEAN NOT NULL DEFAULT false,
  "score" INTEGER NOT NULL DEFAULT 0,
  "join_order" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "game_players_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "game_players_game_id_token_hash_key" ON "game_players"("game_id", "token_hash");
CREATE INDEX "game_players_game_id_join_order_idx" ON "game_players"("game_id", "join_order");
CREATE INDEX "game_players_person_id_idx" ON "game_players"("person_id");
ALTER TABLE "game_players"
  ADD CONSTRAINT "game_players_game_id_fkey"
  FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "game_players"
  ADD CONSTRAINT "game_players_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "mindreader_prompts" (
  "id" TEXT NOT NULL,
  "game_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "author_id" TEXT NOT NULL,
  "round" INTEGER NOT NULL,
  "slot" INTEGER NOT NULL,
  "left_label" TEXT NOT NULL DEFAULT '',
  "right_label" TEXT NOT NULL DEFAULT '',
  "target_center" DOUBLE PRECISION,
  "clue" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "mindreader_prompts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "mindreader_prompts_round_check" CHECK ("round" BETWEEN 1 AND 3),
  CONSTRAINT "mindreader_prompts_slot_check" CHECK ("slot" BETWEEN 1 AND 3)
);

CREATE UNIQUE INDEX "mindreader_prompts_game_id_author_id_round_slot_key" ON "mindreader_prompts"("game_id", "author_id", "round", "slot");
CREATE INDEX "mindreader_prompts_game_id_round_idx" ON "mindreader_prompts"("game_id", "round");
ALTER TABLE "mindreader_prompts"
  ADD CONSTRAINT "mindreader_prompts_game_id_fkey"
  FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "mindreader_prompts"
  ADD CONSTRAINT "mindreader_prompts_author_id_fkey"
  FOREIGN KEY ("author_id") REFERENCES "game_players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "mindreader_guesses" (
  "id" TEXT NOT NULL,
  "game_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "prompt_id" TEXT NOT NULL,
  "guesser_id" TEXT NOT NULL,
  "guessed_center" DOUBLE PRECISION NOT NULL DEFAULT 50,
  "points" INTEGER NOT NULL DEFAULT 0,
  "locked" BOOLEAN NOT NULL DEFAULT false,
  "locked_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "mindreader_guesses_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "mindreader_guesses_prompt_id_guesser_id_key" ON "mindreader_guesses"("prompt_id", "guesser_id");
CREATE INDEX "mindreader_guesses_game_id_guesser_id_idx" ON "mindreader_guesses"("game_id", "guesser_id");
ALTER TABLE "mindreader_guesses"
  ADD CONSTRAINT "mindreader_guesses_game_id_fkey"
  FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "mindreader_guesses"
  ADD CONSTRAINT "mindreader_guesses_prompt_id_fkey"
  FOREIGN KEY ("prompt_id") REFERENCES "mindreader_prompts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "mindreader_guesses"
  ADD CONSTRAINT "mindreader_guesses_guesser_id_fkey"
  FOREIGN KEY ("guesser_id") REFERENCES "game_players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "mindreader_member_scores" (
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
  CONSTRAINT "mindreader_member_scores_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "mindreader_member_scores_game_id_person_id_key" ON "mindreader_member_scores"("game_id", "person_id");
CREATE INDEX "mindreader_member_scores_family_id_played_at_idx" ON "mindreader_member_scores"("family_id", "played_at");
CREATE INDEX "mindreader_member_scores_person_id_played_at_idx" ON "mindreader_member_scores"("person_id", "played_at");
ALTER TABLE "mindreader_member_scores"
  ADD CONSTRAINT "mindreader_member_scores_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "mindreader_member_scores"
  ADD CONSTRAINT "mindreader_member_scores_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "game_join_attempts" (
  "id" TEXT NOT NULL,
  "ip_hash" TEXT NOT NULL,
  "failed_count" INTEGER NOT NULL DEFAULT 0,
  "window_started_at" TIMESTAMP(3) NOT NULL,
  "locked_until" TIMESTAMP(3),
  CONSTRAINT "game_join_attempts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "game_join_attempts_ip_hash_key" ON "game_join_attempts"("ip_hash");

CREATE OR REPLACE FUNCTION app_game_code_hash() RETURNS TEXT AS $$
  SELECT NULLIF(current_setting('app.game_code_hash', true), '');
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_game_id_for_code() RETURNS TEXT AS $$
  SELECT g."id" FROM "games" g
  WHERE g."code_hash" = app_game_code_hash()
    AND g."expires_at" > (NOW() AT TIME ZONE 'UTC')
    AND g."status" <> 'expired'
  LIMIT 1;
$$ LANGUAGE sql STABLE;

ALTER TABLE "games" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "games" FORCE ROW LEVEL SECURITY;
ALTER TABLE "game_players" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "game_players" FORCE ROW LEVEL SECURITY;
ALTER TABLE "mindreader_prompts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mindreader_prompts" FORCE ROW LEVEL SECURITY;
ALTER TABLE "mindreader_guesses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mindreader_guesses" FORCE ROW LEVEL SECURITY;
ALTER TABLE "mindreader_member_scores" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mindreader_member_scores" FORCE ROW LEVEL SECURITY;
ALTER TABLE "game_join_attempts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "game_join_attempts" FORCE ROW LEVEL SECURITY;

CREATE POLICY "games_all" ON "games"
  FOR ALL
  USING (app_user_in_family("family_id") OR "code_hash" = app_game_code_hash())
  WITH CHECK (app_user_in_family("family_id") OR "code_hash" = app_game_code_hash());

CREATE POLICY "game_players_all" ON "game_players"
  FOR ALL
  USING (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code())
  WITH CHECK (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code());

CREATE POLICY "mindreader_prompts_all" ON "mindreader_prompts"
  FOR ALL
  USING (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code())
  WITH CHECK (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code());

CREATE POLICY "mindreader_guesses_all" ON "mindreader_guesses"
  FOR ALL
  USING (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code())
  WITH CHECK (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code());

CREATE POLICY "mindreader_member_scores_select" ON "mindreader_member_scores"
  FOR SELECT
  USING (app_user_in_family("family_id"));
CREATE POLICY "mindreader_member_scores_insert" ON "mindreader_member_scores"
  FOR INSERT
  WITH CHECK (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code());

CREATE POLICY "game_join_attempts_all" ON "game_join_attempts"
  FOR ALL
  USING (app_game_code_hash() IS NOT NULL)
  WITH CHECK (app_game_code_hash() IS NOT NULL);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "games" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "game_players" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "mindreader_prompts" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "mindreader_guesses" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "mindreader_member_scores" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "game_join_attempts" TO app_rls;
    GRANT EXECUTE ON FUNCTION app_game_code_hash() TO app_rls;
    GRANT EXECUTE ON FUNCTION app_game_id_for_code() TO app_rls;
  END IF;
END
$$;
