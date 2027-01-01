-- Host-controlled Mindreader reveal navigation shared by every player.

ALTER TABLE "games" ADD COLUMN "host_controls_reveal" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "games" ADD COLUMN "reveal_index" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "games"
  ADD CONSTRAINT "games_reveal_index_check" CHECK ("reveal_index" >= 0);
