-- Know Me? game tables, Round 2 format, and expanded game type/phase checks.

ALTER TABLE "games" DROP CONSTRAINT "games_game_type_check";
ALTER TABLE "games" DROP CONSTRAINT "games_phase_check";
ALTER TABLE "games" ADD COLUMN "round2_format" TEXT NOT NULL DEFAULT 'a';
ALTER TABLE "games"
  ADD CONSTRAINT "games_game_type_check" CHECK ("game_type" IN ('mindreader', 'know-me'));
ALTER TABLE "games"
  ADD CONSTRAINT "games_phase_check" CHECK ("phase" IN ('lobby', 'clue', 'answer', 'prepare', 'guess', 'reveal', 'finished'));
ALTER TABLE "games"
  ADD CONSTRAINT "games_round2_format_check" CHECK ("round2_format" IN ('a', 'b', 'c'));

CREATE TABLE "know_me_prompts" (
  "id" TEXT NOT NULL,
  "game_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "author_id" TEXT,
  "round" INTEGER NOT NULL,
  "slot" INTEGER NOT NULL,
  "kind" TEXT NOT NULL,
  "prompt_key" TEXT NOT NULL DEFAULT '',
  "text" TEXT NOT NULL,
  "scale_low" TEXT NOT NULL DEFAULT '',
  "scale_high" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "know_me_prompts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "know_me_prompts_round_check" CHECK ("round" BETWEEN 1 AND 3),
  CONSTRAINT "know_me_prompts_kind_check" CHECK ("kind" IN ('obscure', 'most-likely', 'scale', 'who-wrote'))
);

CREATE INDEX "know_me_prompts_game_id_round_idx" ON "know_me_prompts"("game_id", "round");
ALTER TABLE "know_me_prompts"
  ADD CONSTRAINT "know_me_prompts_game_id_fkey"
  FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "know_me_prompts"
  ADD CONSTRAINT "know_me_prompts_author_id_fkey"
  FOREIGN KEY ("author_id") REFERENCES "game_players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "know_me_answers" (
  "id" TEXT NOT NULL,
  "game_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "prompt_id" TEXT NOT NULL,
  "player_id" TEXT NOT NULL,
  "text" TEXT NOT NULL DEFAULT '',
  "scale_value" INTEGER,
  "picked_player_id" TEXT,
  "decoys_json" TEXT NOT NULL DEFAULT '[]',
  "choices_json" TEXT NOT NULL DEFAULT '[]',
  "locked" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "know_me_answers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "know_me_answers_scale_check" CHECK ("scale_value" IS NULL OR ("scale_value" BETWEEN 1 AND 10))
);

CREATE UNIQUE INDEX "know_me_answers_prompt_id_player_id_key" ON "know_me_answers"("prompt_id", "player_id");
CREATE INDEX "know_me_answers_game_id_player_id_idx" ON "know_me_answers"("game_id", "player_id");
ALTER TABLE "know_me_answers"
  ADD CONSTRAINT "know_me_answers_game_id_fkey"
  FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "know_me_answers"
  ADD CONSTRAINT "know_me_answers_prompt_id_fkey"
  FOREIGN KEY ("prompt_id") REFERENCES "know_me_prompts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "know_me_answers"
  ADD CONSTRAINT "know_me_answers_player_id_fkey"
  FOREIGN KEY ("player_id") REFERENCES "game_players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "know_me_guesses" (
  "id" TEXT NOT NULL,
  "game_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "prompt_id" TEXT NOT NULL,
  "guesser_id" TEXT NOT NULL,
  "target_player_id" TEXT NOT NULL DEFAULT '',
  "choice_text" TEXT NOT NULL DEFAULT '',
  "picked_player_id" TEXT NOT NULL DEFAULT '',
  "points" INTEGER NOT NULL DEFAULT 0,
  "locked" BOOLEAN NOT NULL DEFAULT false,
  "locked_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "know_me_guesses_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "know_me_guesses_prompt_id_guesser_id_target_player_id_key" ON "know_me_guesses"("prompt_id", "guesser_id", "target_player_id");
CREATE INDEX "know_me_guesses_game_id_guesser_id_idx" ON "know_me_guesses"("game_id", "guesser_id");
ALTER TABLE "know_me_guesses"
  ADD CONSTRAINT "know_me_guesses_game_id_fkey"
  FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "know_me_guesses"
  ADD CONSTRAINT "know_me_guesses_prompt_id_fkey"
  FOREIGN KEY ("prompt_id") REFERENCES "know_me_prompts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "know_me_guesses"
  ADD CONSTRAINT "know_me_guesses_guesser_id_fkey"
  FOREIGN KEY ("guesser_id") REFERENCES "game_players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "know_me_member_scores" (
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
  CONSTRAINT "know_me_member_scores_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "know_me_member_scores_game_id_person_id_key" ON "know_me_member_scores"("game_id", "person_id");
CREATE INDEX "know_me_member_scores_family_id_played_at_idx" ON "know_me_member_scores"("family_id", "played_at");
CREATE INDEX "know_me_member_scores_person_id_played_at_idx" ON "know_me_member_scores"("person_id", "played_at");
ALTER TABLE "know_me_member_scores"
  ADD CONSTRAINT "know_me_member_scores_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "know_me_member_scores"
  ADD CONSTRAINT "know_me_member_scores_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "know_me_prompts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "know_me_prompts" FORCE ROW LEVEL SECURITY;
ALTER TABLE "know_me_answers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "know_me_answers" FORCE ROW LEVEL SECURITY;
ALTER TABLE "know_me_guesses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "know_me_guesses" FORCE ROW LEVEL SECURITY;
ALTER TABLE "know_me_member_scores" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "know_me_member_scores" FORCE ROW LEVEL SECURITY;

CREATE POLICY "know_me_prompts_all" ON "know_me_prompts"
  FOR ALL
  USING (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code())
  WITH CHECK (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code());

CREATE POLICY "know_me_answers_all" ON "know_me_answers"
  FOR ALL
  USING (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code())
  WITH CHECK (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code());

CREATE POLICY "know_me_guesses_all" ON "know_me_guesses"
  FOR ALL
  USING (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code())
  WITH CHECK (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code());

CREATE POLICY "know_me_member_scores_select" ON "know_me_member_scores"
  FOR SELECT
  USING (
    app_user_in_family("family_id")
    OR EXISTS (
      SELECT 1 FROM "games" g
      WHERE g."id" = "know_me_member_scores"."game_id"
        AND g."code_hash" = app_game_code_hash()
    )
  );

CREATE POLICY "know_me_member_scores_insert" ON "know_me_member_scores"
  FOR INSERT
  WITH CHECK (
    app_user_in_family("family_id")
    OR EXISTS (
      SELECT 1 FROM "games" g
      WHERE g."id" = "know_me_member_scores"."game_id"
        AND g."code_hash" = app_game_code_hash()
    )
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "know_me_prompts" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "know_me_answers" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "know_me_guesses" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "know_me_member_scores" TO app_rls;
  END IF;
END
$$;
