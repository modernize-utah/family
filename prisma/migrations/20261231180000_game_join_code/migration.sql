-- Store lobby join codes so family members can open games that have not started.

ALTER TABLE "games" ADD COLUMN "join_code" TEXT NOT NULL DEFAULT '';
ALTER TABLE "games"
  ADD CONSTRAINT "games_join_code_check" CHECK ("join_code" = '' OR "join_code" ~ '^[A-Z]{4}$');
