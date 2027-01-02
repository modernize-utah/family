import { fitwordPath } from "@/lib/fitword";
import { knowMePath } from "@/lib/know-me";
import { isGameCode, mindreaderPath, normalizeGameCode } from "@/lib/mindreader";
import { yahtzeePath } from "@/lib/yahtzee";

export { isGameCode, normalizeGameCode };

export const GAME_TYPES = ["mindreader", "know-me", "fitword", "yahtzee"] as const;
export type GameType = (typeof GAME_TYPES)[number];

export function isGameType(value: string): value is GameType {
  return GAME_TYPES.includes(value as GameType);
}

export function gameTypeLabel(gameType: string): string {
  if (gameType === "mindreader") {
    return "Mindreader";
  }
  if (gameType === "know-me") {
    return "Know Me?";
  }
  if (gameType === "fitword") {
    return "Fitword";
  }
  if (gameType === "yahtzee") {
    return "Yahtzee";
  }
  return gameType;
}

export type OpenFamilyGame = {
  id: string;
  gameType: GameType;
  title: string;
  hostName: string;
  playerCount: number;
  code: string;
  path: string;
  status: "lobby" | "playing";
  createdAt: string;
};

export function gamePlayPath(gameType: string, code: string): string | null {
  const normalized = normalizeGameCode(code);
  if (!isGameCode(normalized)) {
    return null;
  }
  if (gameType === "mindreader") {
    return mindreaderPath(normalized);
  }
  if (gameType === "know-me") {
    return knowMePath(normalized);
  }
  if (gameType === "fitword") {
    return fitwordPath(normalized);
  }
  if (gameType === "yahtzee") {
    return yahtzeePath(normalized);
  }
  return null;
}
