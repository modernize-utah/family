import type { FitwordPhase, FitwordRound3Variant, FitwordStatus } from "@/lib/fitword";
import type { PlayerRow } from "@/server/games/types";

export type FitwordGameRow = {
  id: string;
  familyId: string;
  hostPersonId: string;
  gameType: string;
  codeHash: string;
  status: FitwordStatus;
  clueSeconds: number;
  guessSeconds: number;
  round3Variant: FitwordRound3Variant;
  round: number;
  phase: FitwordPhase;
  phaseEndsAt: string | null;
  version: number;
  rematchCode: string;
  scoresRecorded: boolean;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
};

export type FitwordPromptRow = {
  id: string;
  gameId: string;
  familyId: string;
  authorId: string;
  targetPlayerId: string | null;
  round: number;
  slot: number;
  adjective1: string;
  adjective2: string;
  adjective3: string;
  constraintText: string;
  seedWord: string;
};

export type FitwordAnswerRow = {
  id: string;
  gameId: string;
  familyId: string;
  promptId: string;
  playerId: string;
  word: string;
  locked: boolean;
};

export type FitwordVoteRow = {
  id: string;
  gameId: string;
  familyId: string;
  promptId: string;
  voterId: string;
  answerId: string;
  locked: boolean;
};

export type FitwordAuthorGuessRow = {
  id: string;
  gameId: string;
  familyId: string;
  promptId: string;
  answerId: string;
  guesserId: string;
  pickedPlayerId: string;
  points: number;
  locked: boolean;
};

export type FitwordSnapshot = {
  game: FitwordGameRow;
  players: PlayerRow[];
  prompts: FitwordPromptRow[];
  answers: FitwordAnswerRow[];
  votes: FitwordVoteRow[];
  authorGuesses: FitwordAuthorGuessRow[];
};

export type FitwordPlayerView = {
  id: string;
  displayName: string;
  isHost: boolean;
  score: number;
  joinOrder: number;
  you: boolean;
};

export type FitwordWritePromptView = {
  id: string;
  slot: number;
  adjective1: string;
  adjective2: string;
  adjective3: string;
  constraintText: string;
  seedWord: string;
  targetPlayerId: string | null;
  targetPlayerName: string;
  word: string;
};

export type FitwordBallotView = {
  id: string;
  text: string;
};

export type FitwordVotePromptView = {
  id: string;
  slot: number;
  adjective1: string;
  adjective2: string;
  adjective3: string;
  constraintText: string;
  seedWord: string;
  ballots: FitwordBallotView[];
  draftAnswerId: string;
};

export type FitwordIdentifyPromptView = {
  promptId: string;
  answerId: string;
  text: string;
  adjective1: string;
  adjective2: string;
  adjective3: string;
  players: Array<{ id: string; displayName: string }>;
  draftPlayerId: string;
};

export type FitwordRevealItem = {
  promptId: string;
  slot: number;
  adjective1: string;
  adjective2: string;
  adjective3: string;
  constraintText: string;
  seedWord: string;
  adjectiveAuthorName: string;
  targetPlayerName: string;
  answers: Array<{
    answerId: string;
    word: string;
    authorName: string;
    votes: number;
    bonus: boolean;
  }>;
  authorGuesses: Array<{ guesserName: string; word: string; pickedName: string; points: number }>;
};

export type FitwordState = {
  code: string;
  joined: boolean;
  status: FitwordStatus;
  phase: FitwordPhase;
  round: number;
  version: number;
  writeSeconds: number;
  voteSeconds: number;
  round3Variant: FitwordRound3Variant;
  phaseEndsAt: string | null;
  rematchCode: string;
  playerCount: number;
  you: { id: string; displayName: string; isHost: boolean; score: number } | null;
  players: FitwordPlayerView[];
  writePrompts: FitwordWritePromptView[];
  votePrompt: FitwordVotePromptView | null;
  identifyPrompt: FitwordIdentifyPromptView | null;
  remainingVotes: number;
  reveal: FitwordRevealItem[];
  winners: string[];
};
