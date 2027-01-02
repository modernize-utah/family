import type { YahtzeeCard, YahtzeeMode, YahtzeeRosterPerson, YahtzeeScores } from "@/lib/yahtzee";
import type { PlayerRow } from "@/server/games/types";

export type YahtzeeStatus = "lobby" | "playing" | "finished" | "expired";

export type YahtzeeGameRow = {
  id: string;
  familyId: string;
  hostPersonId: string;
  gameType: string;
  codeHash: string;
  status: YahtzeeStatus;
  yahtzeeMode: YahtzeeMode;
  yahtzeeScores: YahtzeeCard;
  yahtzeeRoster: YahtzeeRosterPerson[];
  phase: "playing" | "finished" | "lobby";
  version: number;
  scoresRecorded: boolean;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
};

export type YahtzeeSnapshot = {
  game: YahtzeeGameRow;
  players: PlayerRow[];
};

export type YahtzeePlayerView = {
  id: string;
  displayName: string;
  personId: string | null;
  isHost: boolean;
  joinOrder: number;
  you: boolean;
  canEdit: boolean;
  canRemove: boolean;
  canRename: boolean;
  scores: YahtzeeScores;
  upperTotal: number;
  upperBonus: number;
  lowerTotal: number;
  total: number;
};

export type YahtzeeState = {
  code: string;
  familyId: string;
  joined: boolean;
  mode: YahtzeeMode;
  status: YahtzeeStatus;
  version: number;
  playerCount: number;
  you: { id: string; displayName: string; isHost: boolean; total: number } | null;
  canManagePlayers: boolean;
  canReorderPlayers: boolean;
  canRenamePlayers: boolean;
  canFinish: boolean;
  familyMembers: YahtzeeRosterPerson[];
  players: YahtzeePlayerView[];
  winners: string[];
};
