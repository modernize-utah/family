import { isGameCode, normalizeGameCode } from "@/lib/mindreader";
import {
  KNOW_ME_MOST_LIKELY,
  KNOW_ME_OBSCURE,
  KNOW_ME_SCALE,
  KNOW_ME_WHO_WROTE,
  obscureByKey,
  type KnowMeObscurePrompt,
  type KnowMeScalePrompt,
} from "@/lib/know-me-prompts";

export const KNOW_ME_MIN_PLAYERS = 2;
export const KNOW_ME_MAX_PLAYERS = 10;
export const KNOW_ME_PROMPTS_PER_PLAYER = 3;
export const KNOW_ME_ROUNDS = 3;
export const KNOW_ME_DEFAULT_ANSWER_SECONDS = 300;
export const KNOW_ME_DEFAULT_GUESS_SECONDS = 20;
export const KNOW_ME_ANSWER_MAX = 80;
export const KNOW_ME_ANSWER_SECONDS_MIN = 30;
export const KNOW_ME_ANSWER_SECONDS_MAX = 900;
export const KNOW_ME_GUESS_SECONDS_MIN = 10;
export const KNOW_ME_GUESS_SECONDS_MAX = 120;
export const KNOW_ME_ROUND2_FORMATS = ["a", "b", "c"] as const;

export type KnowMePhase = "lobby" | "answer" | "prepare" | "guess" | "reveal" | "finished";
export type KnowMeStatus = "lobby" | "playing" | "finished" | "expired";
export type KnowMeRound2Format = (typeof KNOW_ME_ROUND2_FORMATS)[number];
export type KnowMePromptKind = "obscure" | "most-likely" | "scale" | "who-wrote";

export { isGameCode, normalizeGameCode };

export function knowMePath(code: string): string {
  return `/games/know-me/${normalizeGameCode(code)}`;
}

export function cleanAnswer(value: string): string {
  return value.trim().replace(/\s+/g, " ").slice(0, KNOW_ME_ANSWER_MAX);
}

export function answersMatch(left: string, right: string): boolean {
  return cleanAnswer(left).toLowerCase() === cleanAnswer(right).toLowerCase();
}

export function isRound2Format(value: string): value is KnowMeRound2Format {
  return KNOW_ME_ROUND2_FORMATS.includes(value as KnowMeRound2Format);
}

export function clampScale(value: number): number {
  if (!Number.isFinite(value)) {
    return 5;
  }
  return Math.min(10, Math.max(1, Math.round(value)));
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

export function drawUnique<T>(items: readonly T[], count: number, random = Math.random): T[] {
  return shuffle(items, random).slice(0, Math.min(count, items.length));
}

export function drawObscurePrompts(playerCount: number, random = Math.random): KnowMeObscurePrompt[] {
  return drawUnique(KNOW_ME_OBSCURE, playerCount * KNOW_ME_PROMPTS_PER_PLAYER, random);
}

export function drawMostLikely(count: number, random = Math.random) {
  return drawUnique(KNOW_ME_MOST_LIKELY, count, random);
}

export function drawScale(count: number, random = Math.random): KnowMeScalePrompt[] {
  return drawUnique(KNOW_ME_SCALE, count, random);
}

export function drawWhoWrote(random = Math.random) {
  return drawUnique(KNOW_ME_WHO_WROTE, 1, random)[0] ?? KNOW_ME_WHO_WROTE[0];
}

const FALLBACK_SPARES = [
  "Something surprising",
  "A quiet favorite",
  "An unexpected pick",
  "A homemade version",
  "A lucky guess",
  "Something from last year",
];

export function fallbackDecoys(promptKey: string, answer: string): [string, string, string] {
  const prompt = obscureByKey(promptKey);
  const pool = [...(prompt?.fallbacks ?? FALLBACK_SPARES), ...FALLBACK_SPARES].filter(
    (item, index, items) =>
      !answersMatch(item, answer) && items.findIndex((other) => answersMatch(other, item)) === index,
  );
  return [pool[0] as string, pool[1] as string, pool[2] as string];
}

export function uniqueDecoys(answer: string, decoys: readonly string[], fallbacks: readonly string[]): [string, string, string] {
  const seen = new Set([cleanAnswer(answer).toLowerCase()]);
  const picked: string[] = [];
  for (const item of [...decoys, ...fallbacks, "A surprising answer", "A quiet favorite", "An unexpected pick"]) {
    const cleaned = cleanAnswer(item);
    const key = cleaned.toLowerCase();
    if (!cleaned || seen.has(key)) {
      continue;
    }
    seen.add(key);
    picked.push(cleaned);
    if (picked.length === 3) {
      break;
    }
  }
  return [picked[0] as string, picked[1] as string, picked[2] as string];
}

export function buildChoices(answer: string, decoys: readonly [string, string, string], random = Math.random): string[] {
  return shuffle([cleanAnswer(answer), ...decoys], random);
}

export function scoreRound1Guess(trueAnswer: string, choice: string): number {
  return answersMatch(trueAnswer, choice) ? 1 : 0;
}

export function majorityPlayerIds(votes: readonly string[]): string[] {
  const counts = new Map<string, number>();
  for (const vote of votes) {
    if (!vote) {
      continue;
    }
    counts.set(vote, (counts.get(vote) ?? 0) + 1);
  }
  const best = Math.max(0, ...counts.values());
  if (best === 0) {
    return [];
  }
  return [...counts.entries()].filter(([, count]) => count === best).map(([id]) => id);
}

export function highestScalePlayerIds(ratings: ReadonlyArray<{ playerId: string; value: number | null }>): string[] {
  const scored = ratings.filter((row) => row.value != null) as Array<{ playerId: string; value: number }>;
  if (scored.length === 0) {
    return [];
  }
  const best = Math.max(...scored.map((row) => row.value));
  return scored.filter((row) => row.value === best).map((row) => row.playerId);
}

export function scoreMajorityPick(pickedPlayerId: string, votes: readonly string[]): number {
  return majorityPlayerIds(votes).includes(pickedPlayerId) ? 1 : 0;
}

export function scoreHighestPick(
  pickedPlayerId: string,
  ratings: ReadonlyArray<{ playerId: string; value: number | null }>,
): number {
  return highestScalePlayerIds(ratings).includes(pickedPlayerId) ? 1 : 0;
}

export function scoreWhoWrote(targetPlayerId: string, pickedPlayerId: string): number {
  return targetPlayerId && targetPlayerId === pickedPlayerId ? 1 : 0;
}

export function guessSecondsTotal(guessCount: number, guessSeconds: number): number {
  return Math.max(0, guessCount) * Math.max(0, guessSeconds);
}

export function round2PromptPlan(format: KnowMeRound2Format): Array<"most-likely" | "scale"> {
  if (format === "b") {
    return ["most-likely", "most-likely"];
  }
  if (format === "c") {
    return ["scale", "scale"];
  }
  return ["most-likely", "scale"];
}
