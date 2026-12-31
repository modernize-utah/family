import { fitwordPath } from "@/lib/fitword";
import { knowMePath } from "@/lib/know-me";
import { isGameCode, mindreaderPath, normalizeGameCode } from "@/lib/mindreader";

export { isGameCode, normalizeGameCode };

export const GAME_TYPES = ["mindreader", "know-me", "fitword"] as const;
export type GameType = (typeof GAME_TYPES)[number];

export function isGameType(value: string): value is GameType {
  return GAME_TYPES.includes(value as GameType);
}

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
  return null;
}
