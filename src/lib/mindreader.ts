export const MINDREADER_CODE_LENGTH = 4;
export const MINDREADER_MIN_PLAYERS = 2;
export const MINDREADER_MAX_PLAYERS = 10;
export const MINDREADER_PROMPTS_PER_ROUND = 3;
export const MINDREADER_ROUNDS = 3;
export const MINDREADER_DEFAULT_CLUE_SECONDS = 300;
export const MINDREADER_DEFAULT_GUESS_SECONDS = 30;
export const MINDREADER_WINDOW = 20;
export const MINDREADER_TARGET_MIN = 0;
export const MINDREADER_TARGET_MAX = 100;
export const MINDREADER_NAME_MAX = 24;
export const MINDREADER_LABEL_MAX = 40;
export const MINDREADER_CLUE_MAX = 80;
export const MINDREADER_CLUE_SECONDS_MIN = 30;
export const MINDREADER_CLUE_SECONDS_MAX = 900;
export const MINDREADER_GUESS_SECONDS_MIN = 10;
export const MINDREADER_GUESS_SECONDS_MAX = 120;

export const MINDREADER_PLAYER_COLORS = [
  "#38bdf8",
  "#a78bfa",
  "#4ade80",
  "#fb7185",
  "#facc15",
  "#22d3ee",
  "#f472b6",
  "#fb923c",
  "#818cf8",
  "#2dd4bf",
] as const;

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

export function playerColor(joinOrder: number): string {
  const index = Math.max(0, Math.round(joinOrder) - 1) % MINDREADER_PLAYER_COLORS.length;
  return MINDREADER_PLAYER_COLORS[index] ?? MINDREADER_PLAYER_COLORS[0];
}

export function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let next = Math.imul(state ^ (state >>> 15), 1 | state);
    next = (next + Math.imul(next ^ (next >>> 7), 61 | next)) ^ next;
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], random = Math.random): T[] {
  const next = [...items];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    const current = next[index] as T;
    next[index] = next[swap] as T;
    next[swap] = current;
  }
  return next;
}

export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  return shuffle(items, mulberry32(hashSeed(seed)));
}
