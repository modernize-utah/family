import type { KnowMeDecoySource, KnowMePhase, KnowMePromptKind, KnowMeRound2Format, KnowMeStatus } from "@/lib/know-me";
import type { PlayerRow } from "@/server/games/types";

export type KnowMeGameRow = {
  id: string;
  familyId: string;
  hostPersonId: string;
  gameType: string;
  codeHash: string;
  status: KnowMeStatus;
  clueSeconds: number;
  guessSeconds: number;
  round2Format: KnowMeRound2Format;
  decoySource: KnowMeDecoySource;
  round: number;
  phase: KnowMePhase;
  phaseEndsAt: string | null;
  version: number;
  rematchCode: string;
  scoresRecorded: boolean;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
};

export type KnowMePromptRow = {
  id: string;
  gameId: string;
  familyId: string;
  authorId: string | null;
  round: number;
  slot: number;
  kind: KnowMePromptKind;
  promptKey: string;
  text: string;
  scaleLow: string;
  scaleHigh: string;
};

export type KnowMeAnswerRow = {
  id: string;
  gameId: string;
  familyId: string;
  promptId: string;
  playerId: string;
  text: string;
  scaleValue: number | null;
  pickedPlayerId: string | null;
  decoys: string[];
  choices: string[];
  locked: boolean;
};

export type KnowMeGuessRow = {
  id: string;
  gameId: string;
  familyId: string;
  promptId: string;
  guesserId: string;
  targetPlayerId: string;
  choiceText: string;
  pickedPlayerId: string;
  points: number;
  locked: boolean;
};

export type KnowMeSnapshot = {
  game: KnowMeGameRow;
  players: PlayerRow[];
  prompts: KnowMePromptRow[];
  answers: KnowMeAnswerRow[];
  guesses: KnowMeGuessRow[];
};

export type KnowMePlayerView = {
  id: string;
  displayName: string;
  isHost: boolean;
  score: number;
  joinOrder: number;
  you: boolean;
};

export type KnowMeAnswerPromptView = {
  id: string;
  slot: number;
  kind: KnowMePromptKind;
  text: string;
  scaleLow: string;
  scaleHigh: string;
  answerText: string;
  scaleValue: number | null;
  pickedPlayerId: string | null;
  decoys: string[];
};

export type KnowMeGuessPromptView = {
  id: string;
  kind: KnowMePromptKind;
  text: string;
  authorId: string;
  authorName: string;
  choices: string[];
  answers: Array<{ targetPlayerId: string; text: string }>;
  draftChoice: string;
  draftPlayerId: string;
};

export type KnowMeRevealItem = {
  promptId: string;
  kind: KnowMePromptKind;
  text: string;
  authorName: string;
  trueAnswer: string;
  scaleValue: number | null;
  pickedPlayerName: string;
  choices: string[];
  votes: Array<{ playerName: string; pickedName: string }>;
  ratings: Array<{ playerName: string; value: number | null }>;
  guesses: Array<{ guesserName: string; choice: string; points: number }>;
};

export type KnowMeState = {
  code: string;
  joined: boolean;
  status: KnowMeStatus;
  phase: KnowMePhase;
  round: number;
  version: number;
  answerSeconds: number;
  guessSeconds: number;
  round2Format: KnowMeRound2Format;
  decoySource: KnowMeDecoySource;
  phaseEndsAt: string | null;
  rematchCode: string;
  playerCount: number;
  you: { id: string; displayName: string; isHost: boolean; score: number } | null;
  players: KnowMePlayerView[];
  answerPrompts: KnowMeAnswerPromptView[];
  guessPrompt: KnowMeGuessPromptView | null;
  remainingGuesses: number;
  preparing: boolean;
  reveal: KnowMeRevealItem[];
  winners: string[];
};
