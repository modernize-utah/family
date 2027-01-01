import type { MindreaderPhase, MindreaderStatus } from "@/lib/mindreader";

export type GameRow = {
  id: string;
  familyId: string;
  hostPersonId: string;
  gameType: string;
  codeHash: string;
  status: MindreaderStatus;
  clueSeconds: number;
  guessSeconds: number;
  round2Format: string;
  round: number;
  phase: MindreaderPhase;
  hostControlsReveal: boolean;
  revealIndex: number;
  phaseEndsAt: string | null;
  version: number;
  rematchCode: string;
  scoresRecorded: boolean;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
};

export type PlayerRow = {
  id: string;
  gameId: string;
  familyId: string;
  personId: string | null;
  displayName: string;
  tokenHash: string;
  isHost: boolean;
  score: number;
  joinOrder: number;
};

export type PromptRow = {
  id: string;
  gameId: string;
  familyId: string;
  authorId: string;
  round: number;
  slot: number;
  leftLabel: string;
  rightLabel: string;
  targetCenter: number | null;
  clue: string;
};

export type GuessRow = {
  id: string;
  gameId: string;
  familyId: string;
  promptId: string;
  guesserId: string;
  guessedCenter: number;
  points: number;
  locked: boolean;
};

export type GameSnapshot = {
  game: GameRow;
  players: PlayerRow[];
  prompts: PromptRow[];
  guesses: GuessRow[];
};

export type MemberScoreRow = {
  id: string;
  gameId: string;
  familyId: string;
  personId: string;
  displayName: string;
  score: number;
  placement: number;
  won: boolean;
  playerCount: number;
  playedAt: string;
};

export type MindreaderPlayerView = {
  id: string;
  displayName: string;
  isHost: boolean;
  score: number;
  joinOrder: number;
  color: string;
  you: boolean;
};

export type MindreaderPromptView = {
  id: string;
  slot: number;
  leftLabel: string;
  rightLabel: string;
  clue: string;
  targetCenter: number | null;
  authorId: string;
  authorName: string;
};

export type MindreaderGuessView = {
  promptId: string;
  guesserId: string;
  guesserName: string;
  color: string;
  guessedCenter: number;
  points: number;
  locked: boolean;
};

export type MindreaderState = {
  code: string;
  joined: boolean;
  status: MindreaderStatus;
  phase: MindreaderPhase;
  round: number;
  version: number;
  clueSeconds: number;
  guessSeconds: number;
  hostControlsReveal: boolean;
  revealIndex: number;
  phaseEndsAt: string | null;
  rematchCode: string;
  playerCount: number;
  you: { id: string; displayName: string; isHost: boolean; score: number; color: string } | null;
  players: MindreaderPlayerView[];
  cluePrompts: MindreaderPromptView[];
  guessPrompt: MindreaderPromptView | null;
  guessDraft: number | null;
  remainingGuesses: number;
  reveal: Array<{
    prompt: MindreaderPromptView;
    guesses: MindreaderGuessView[];
  }>;
  winners: string[];
};
