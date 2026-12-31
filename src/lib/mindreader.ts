export const MINDREADER_CODE_LENGTH = 4;
export const MINDREADER_MIN_PLAYERS = 2;
export const MINDREADER_MAX_PLAYERS = 10;
export const MINDREADER_PROMPTS_PER_ROUND = 3;
export const MINDREADER_ROUNDS = 3;
export const MINDREADER_DEFAULT_CLUE_SECONDS = 300;
export const MINDREADER_DEFAULT_GUESS_SECONDS = 30;
export const MINDREADER_WINDOW = 20;
export const MINDREADER_TARGET_MIN = 10;
export const MINDREADER_TARGET_MAX = 90;
export const MINDREADER_NAME_MAX = 24;
export const MINDREADER_LABEL_MAX = 40;
export const MINDREADER_CLUE_MAX = 80;
export const MINDREADER_CLUE_SECONDS_MIN = 30;
export const MINDREADER_CLUE_SECONDS_MAX = 900;
export const MINDREADER_GUESS_SECONDS_MIN = 10;
export const MINDREADER_GUESS_SECONDS_MAX = 120;

export const MINDREADER_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ["Underrated", "Overrated"],
  ["Useless invention", "Useful invention"],
  ["Bad habit", "Good habit"],
  ["Guilty pleasure", "Proud accomplishment"],
  ["Needs luck", "Needs skill"],
  ["Fantasy", "Reality"],
  ["Introvert night", "Extrovert night"],
  ["Snack", "Meal"],
  ["Art", "Science"],
  ["Forbidden", "Encouraged"],
  ["Temporary", "Permanent"],
  ["Ordinary", "Extraordinary"],
  ["Dangerous job", "Safe job"],
  ["Hard to spell", "Easy to spell"],
  ["Movie villain", "Movie hero"],
  ["Worst pizza topping", "Best pizza topping"],
  ["Overpriced", "Bargain"],
  ["Scary animal", "Cuddly animal"],
  ["Old-fashioned", "Futuristic"],
  ["Optional", "Essential"],
  ["Messy food", "Neat food"],
  ["Bad superpower", "Good superpower"],
  ["Fiction", "Fact"],
  ["Fragile", "Indestructible"],
  ["Strange smell", "Wonderful smell"],
  ["Kid hobby", "Grown-up hobby"],
  ["Uncool", "Cool"],
  ["Worst chore", "Best chore"],
  ["Chaotic", "Orderly"],
  ["Handmade", "Mass-produced"],
  ["Secret", "Obvious"],
  ["Risky", "Safe"],
  ["Ugly color", "Beautiful color"],
  ["Hard to quit", "Easy to quit"],
  ["Night activity", "Morning activity"],
  ["Bad advice", "Good advice"],
  ["Forgettable song", "Unforgettable song"],
  ["Worst vacation", "Dream vacation"],
  ["Useless talent", "Useful talent"],
  ["Awkward silence", "Great conversation"],
];

export type MindreaderPhase = "lobby" | "clue" | "guess" | "reveal" | "finished";
export type MindreaderStatus = "lobby" | "playing" | "finished" | "expired";

export function normalizeGameCode(value: string): string {
  return value.trim().toUpperCase();
}

export function isGameCode(value: string): boolean {
  return /^[A-Z]{4}$/.test(normalizeGameCode(value));
}

export function clampCenter(value: number): number {
  if (!Number.isFinite(value)) {
    return 50;
  }
  return Math.min(MINDREADER_TARGET_MAX, Math.max(MINDREADER_TARGET_MIN, value));
}

export function randomTarget(random = Math.random): number {
  return clampCenter(MINDREADER_TARGET_MIN + random() * (MINDREADER_TARGET_MAX - MINDREADER_TARGET_MIN));
}

export function randomPair(random = Math.random): [string, string] {
  const pair = MINDREADER_PAIRS[Math.floor(random() * MINDREADER_PAIRS.length)] ?? MINDREADER_PAIRS[0];
  return [pair[0], pair[1]];
}

export function scoreGuess(targetCenter: number, guessedCenter: number): number {
  const offset = Math.abs(guessedCenter - targetCenter);
  const halfWindow = MINDREADER_WINDOW / 2;
  if (offset > halfWindow) {
    return 0;
  }
  const halfBand = halfWindow / 7;
  if (offset <= halfBand) {
    return 4;
  }
  if (offset <= 3 * halfBand) {
    return 3;
  }
  if (offset <= 5 * halfBand) {
    return 2;
  }
  return 1;
}

export function guessSecondsTotal(playerCount: number, guessSeconds: number): number {
  return MINDREADER_PROMPTS_PER_ROUND * Math.max(0, playerCount - 1) * guessSeconds;
}

export function cleanDisplayName(value: string): string {
  return value.trim().replace(/\s+/g, " ").slice(0, MINDREADER_NAME_MAX);
}

export function cleanLabel(value: string): string {
  return value.trim().replace(/\s+/g, " ").slice(0, MINDREADER_LABEL_MAX);
}

export function cleanClue(value: string): string {
  return value.trim().replace(/\s+/g, " ").slice(0, MINDREADER_CLUE_MAX);
}

export function mindreaderPath(code: string): string {
  return `/games/mindreader/${normalizeGameCode(code)}`;
}
