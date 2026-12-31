-- Fitword game tables, Round 3 variant, and expanded game type/phase checks.

ALTER TABLE "games" DROP CONSTRAINT "games_game_type_check";
ALTER TABLE "games" DROP CONSTRAINT "games_phase_check";
ALTER TABLE "games" ADD COLUMN "round3_variant" TEXT NOT NULL DEFAULT 'judge';
ALTER TABLE "games"
  ADD CONSTRAINT "games_game_type_check" CHECK ("game_type" IN ('mindreader', 'know-me', 'fitword'));
ALTER TABLE "games"
  ADD CONSTRAINT "games_phase_check" CHECK ("phase" IN ('lobby', 'clue', 'write', 'answer', 'prepare', 'guess', 'vote', 'judge', 'identify', 'reveal', 'finished'));
ALTER TABLE "games"
  ADD CONSTRAINT "games_round3_variant_check" CHECK ("round3_variant" IN ('judge', 'guess-author', 'reverse', 'targeted', 'constraint'));

CREATE TABLE "fitword_prompts" (
  "id" TEXT NOT NULL,
  "game_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "author_id" TEXT NOT NULL,
  "target_player_id" TEXT,
  "round" INTEGER NOT NULL,
  "slot" INTEGER NOT NULL,
  "adjective1" TEXT NOT NULL DEFAULT '',
  "adjective2" TEXT NOT NULL DEFAULT '',
  "adjective3" TEXT NOT NULL DEFAULT '',
  "constraint_text" TEXT NOT NULL DEFAULT '',
  "seed_word" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "fitword_prompts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fitword_prompts_round_check" CHECK ("round" BETWEEN 1 AND 3),
  CONSTRAINT "fitword_prompts_slot_check" CHECK ("slot" BETWEEN 1 AND 3)
);

CREATE UNIQUE INDEX "fitword_prompts_game_id_author_id_round_slot_key" ON "fitword_prompts"("game_id", "author_id", "round", "slot");
CREATE INDEX "fitword_prompts_game_id_round_idx" ON "fitword_prompts"("game_id", "round");
ALTER TABLE "fitword_prompts"
  ADD CONSTRAINT "fitword_prompts_game_id_fkey"
  FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fitword_prompts"
  ADD CONSTRAINT "fitword_prompts_author_id_fkey"
  FOREIGN KEY ("author_id") REFERENCES "game_players"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fitword_prompts"
  ADD CONSTRAINT "fitword_prompts_target_player_id_fkey"
  FOREIGN KEY ("target_player_id") REFERENCES "game_players"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "fitword_answers" (
  "id" TEXT NOT NULL,
  "game_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "prompt_id" TEXT NOT NULL,
  "player_id" TEXT NOT NULL,
  "word" TEXT NOT NULL DEFAULT '',
  "locked" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "fitword_answers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "fitword_answers_prompt_id_player_id_key" ON "fitword_answers"("prompt_id", "player_id");
CREATE INDEX "fitword_answers_game_id_player_id_idx" ON "fitword_answers"("game_id", "player_id");
ALTER TABLE "fitword_answers"
  ADD CONSTRAINT "fitword_answers_game_id_fkey"
  FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fitword_answers"
  ADD CONSTRAINT "fitword_answers_prompt_id_fkey"
  FOREIGN KEY ("prompt_id") REFERENCES "fitword_prompts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fitword_answers"
  ADD CONSTRAINT "fitword_answers_player_id_fkey"
  FOREIGN KEY ("player_id") REFERENCES "game_players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "fitword_votes" (
  "id" TEXT NOT NULL,
  "game_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "prompt_id" TEXT NOT NULL,
  "voter_id" TEXT NOT NULL,
  "answer_id" TEXT NOT NULL DEFAULT '',
  "locked" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "fitword_votes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "fitword_votes_prompt_id_voter_id_key" ON "fitword_votes"("prompt_id", "voter_id");
CREATE INDEX "fitword_votes_game_id_voter_id_idx" ON "fitword_votes"("game_id", "voter_id");
ALTER TABLE "fitword_votes"
  ADD CONSTRAINT "fitword_votes_game_id_fkey"
  FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fitword_votes"
  ADD CONSTRAINT "fitword_votes_prompt_id_fkey"
  FOREIGN KEY ("prompt_id") REFERENCES "fitword_prompts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fitword_votes"
  ADD CONSTRAINT "fitword_votes_voter_id_fkey"
  FOREIGN KEY ("voter_id") REFERENCES "game_players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "fitword_author_guesses" (
  "id" TEXT NOT NULL,
  "game_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "prompt_id" TEXT NOT NULL,
  "answer_id" TEXT NOT NULL,
  "guesser_id" TEXT NOT NULL,
  "picked_player_id" TEXT NOT NULL DEFAULT '',
  "points" INTEGER NOT NULL DEFAULT 0,
  "locked" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "fitword_author_guesses_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "fitword_author_guesses_prompt_id_guesser_id_answer_id_key" ON "fitword_author_guesses"("prompt_id", "guesser_id", "answer_id");
CREATE INDEX "fitword_author_guesses_game_id_guesser_id_idx" ON "fitword_author_guesses"("game_id", "guesser_id");
ALTER TABLE "fitword_author_guesses"
  ADD CONSTRAINT "fitword_author_guesses_game_id_fkey"
  FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fitword_author_guesses"
  ADD CONSTRAINT "fitword_author_guesses_prompt_id_fkey"
  FOREIGN KEY ("prompt_id") REFERENCES "fitword_prompts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fitword_author_guesses"
  ADD CONSTRAINT "fitword_author_guesses_guesser_id_fkey"
  FOREIGN KEY ("guesser_id") REFERENCES "game_players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "fitword_member_scores" (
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
  CONSTRAINT "fitword_member_scores_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "fitword_member_scores_game_id_person_id_key" ON "fitword_member_scores"("game_id", "person_id");
CREATE INDEX "fitword_member_scores_family_id_played_at_idx" ON "fitword_member_scores"("family_id", "played_at");
CREATE INDEX "fitword_member_scores_person_id_played_at_idx" ON "fitword_member_scores"("person_id", "played_at");
ALTER TABLE "fitword_member_scores"
  ADD CONSTRAINT "fitword_member_scores_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fitword_member_scores"
  ADD CONSTRAINT "fitword_member_scores_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "fitword_prompts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fitword_prompts" FORCE ROW LEVEL SECURITY;
ALTER TABLE "fitword_answers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fitword_answers" FORCE ROW LEVEL SECURITY;
ALTER TABLE "fitword_votes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fitword_votes" FORCE ROW LEVEL SECURITY;
ALTER TABLE "fitword_author_guesses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fitword_author_guesses" FORCE ROW LEVEL SECURITY;
ALTER TABLE "fitword_member_scores" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fitword_member_scores" FORCE ROW LEVEL SECURITY;

CREATE POLICY "fitword_prompts_all" ON "fitword_prompts"
  FOR ALL
  USING (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code())
  WITH CHECK (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code());

CREATE POLICY "fitword_answers_all" ON "fitword_answers"
  FOR ALL
  USING (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code())
  WITH CHECK (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code());

CREATE POLICY "fitword_votes_all" ON "fitword_votes"
  FOR ALL
  USING (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code())
  WITH CHECK (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code());

CREATE POLICY "fitword_author_guesses_all" ON "fitword_author_guesses"
  FOR ALL
  USING (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code())
  WITH CHECK (app_user_in_family("family_id") OR "game_id" = app_game_id_for_code());

CREATE POLICY "fitword_member_scores_select" ON "fitword_member_scores"
  FOR SELECT
  USING (
    app_user_in_family("family_id")
    OR EXISTS (
      SELECT 1 FROM "games" g
      WHERE g."id" = "fitword_member_scores"."game_id"
        AND g."code_hash" = app_game_code_hash()
    )
  );

CREATE POLICY "fitword_member_scores_insert" ON "fitword_member_scores"
  FOR INSERT
  WITH CHECK (
    app_user_in_family("family_id")
    OR EXISTS (
      SELECT 1 FROM "games" g
      WHERE g."id" = "fitword_member_scores"."game_id"
        AND g."code_hash" = app_game_code_hash()
    )
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "fitword_prompts" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "fitword_answers" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "fitword_votes" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "fitword_author_guesses" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "fitword_member_scores" TO app_rls;
  END IF;
END
$$;
