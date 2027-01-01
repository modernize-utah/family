-- Host choice for Know Me? wrong answers: generated decoys or player-written choices.

ALTER TABLE "games" ADD COLUMN "decoy_source" TEXT NOT NULL DEFAULT 'generated';
ALTER TABLE "games"
  ADD CONSTRAINT "games_decoy_source_check" CHECK ("decoy_source" IN ('generated', 'player'));
