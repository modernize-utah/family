import { isGameCode, normalizeGameCode } from "@/lib/mindreader";

export const YAHTZEE_MAX_PLAYERS = 12;
export const YAHTZEE_NAME_MAX = 24;
export const YAHTZEE_UPPER_BONUS_THRESHOLD = 63;
export const YAHTZEE_UPPER_BONUS = 35;
export const YAHTZEE_BONUS_STEP = 100;

export const YAHTZEE_MODES = ["host", "players"] as const;
export type YahtzeeMode = (typeof YAHTZEE_MODES)[number];

export const YAHTZEE_SCORE_CATEGORIES = [
  "aces",
  "twos",
  "threes",
  "fours",
  "fives",
  "sixes",
  "threeKind",
  "fourKind",
  "fullHouse",
  "smallStraight",
  "largeStraight",
  "yahtzee",
  "chance",
  "yahtzeeBonus",
] as const;
export type YahtzeeScoreCategory = (typeof YAHTZEE_SCORE_CATEGORIES)[number];

export const YAHTZEE_UPPER_CATEGORIES = ["aces", "twos", "threes", "fours", "fives", "sixes"] as const;
export const YAHTZEE_LOWER_CATEGORIES = [
  "threeKind",
  "fourKind",
  "fullHouse",
  "smallStraight",
  "largeStraight",
  "yahtzee",
  "chance",
  "yahtzeeBonus",
] as const;

export type YahtzeeScores = Partial<Record<YahtzeeScoreCategory, number>>;
export type YahtzeeCard = Record<string, YahtzeeScores>;

export type YahtzeeRosterPerson = {
  personId: string;
  displayName: string;
};

export const YAHTZEE_CATEGORY_LABELS: Record<YahtzeeScoreCategory | "upperBonus", string> = {
  aces: "Aces",
  twos: "Twos",
  threes: "Threes",
  fours: "Fours",
  fives: "Fives",
  sixes: "Sixes",
  upperBonus: "Bonus if 63 or more",
  threeKind: "Three of a kind",
  fourKind: "Four of a kind",
  fullHouse: "Full house",
  smallStraight: "Small straight",
  largeStraight: "Large straight",
  yahtzee: "Yahtzee",
  chance: "Chance",
  yahtzeeBonus: "Yahtzee bonus",
};

export const YAHTZEE_CATEGORY_HELP: Record<YahtzeeScoreCategory | "upperBonus", string> = {
  aces: "Add only the aces. Five aces scores 5.",
  twos: "Add only the twos. Five twos scores 10.",
  threes: "Add only the threes. Five threes scores 15.",
  fours: "Add only the fours. Five fours scores 20.",
  fives: "Add only the fives. Five fives scores 25.",
  sixes: "Add only the sixes. Five sixes scores 30.",
  upperBonus: "Score 35 extra points when the upper section totals 63 or more.",
  threeKind: "Three dice the same. Score the total of all five dice.",
  fourKind: "Four dice the same. Score the total of all five dice.",
  fullHouse: "Three of one number and two of another. Scores 25.",
  smallStraight: "Four dice in a row. Scores 30.",
  largeStraight: "Five dice in a row. Scores 40.",
  yahtzee: "Five dice the same. Scores 50.",
  chance: "Any combination. Score the total of all five dice.",
  yahtzeeBonus: "Each extra Yahtzee scores 100 after the Yahtzee box is filled with 50.",
};

const UPPER_FACE: Record<(typeof YAHTZEE_UPPER_CATEGORIES)[number], number> = {
  aces: 1,
  twos: 2,
  threes: 3,
  fours: 4,
  fives: 5,
  sixes: 6,
};

export function isYahtzeeMode(value: string): value is YahtzeeMode {
  return YAHTZEE_MODES.includes(value as YahtzeeMode);
}

export function isYahtzeeScoreCategory(value: string): value is YahtzeeScoreCategory {
  return YAHTZEE_SCORE_CATEGORIES.includes(value as YahtzeeScoreCategory);
}

export function yahtzeePath(code: string): string {
  return `/games/yahtzee/${normalizeGameCode(code)}`;
}

export function yahtzeeModeLabel(mode: YahtzeeMode): string {
  return mode === "host" ? "Scorekeeper" : "Everyone scores";
}

export function cleanYahtzeeName(value: string): string {
  return value.trim().replace(/\s+/g, " ").slice(0, YAHTZEE_NAME_MAX);
}

export function yahtzeeFirstName(input: { givenName?: string | null; displayName?: string | null }): string {
  const given = cleanYahtzeeName(input.givenName ?? "");
  if (given) {
    return given;
  }
  const display = cleanYahtzeeName(input.displayName ?? "");
  return display.split(" ")[0] || "Player";
}

export function parseYahtzeeCard(value: unknown): YahtzeeCard {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  const card: YahtzeeCard = {};
  for (const [playerId, scores] of Object.entries(value as Record<string, unknown>)) {
    if (!scores || typeof scores !== "object" || Array.isArray(scores)) {
      continue;
    }
    const next: YahtzeeScores = {};
    for (const [category, score] of Object.entries(scores as Record<string, unknown>)) {
      if (isYahtzeeScoreCategory(category) && typeof score === "number" && Number.isInteger(score)) {
        next[category] = score;
      }
    }
    card[playerId] = next;
  }
  return card;
}

export function parseYahtzeeRoster(value: unknown): YahtzeeRosterPerson[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((row) => {
    if (!row || typeof row !== "object") {
      return [];
    }
    const personId = "personId" in row && typeof row.personId === "string" ? row.personId : "";
    const displayName = "displayName" in row && typeof row.displayName === "string" ? cleanYahtzeeName(row.displayName) : "";
    if (!personId || !displayName) {
      return [];
    }
    return [{ personId, displayName }];
  });
}

export function allowedYahtzeeScores(category: YahtzeeScoreCategory): number[] {
  if (category in UPPER_FACE) {
    const face = UPPER_FACE[category as (typeof YAHTZEE_UPPER_CATEGORIES)[number]];
    return [0, face, face * 2, face * 3, face * 4, face * 5];
  }
  if (category === "threeKind" || category === "fourKind" || category === "chance") {
    return Array.from({ length: 31 }, (_, index) => index);
  }
  if (category === "fullHouse") {
    return [0, 25];
  }
  if (category === "smallStraight") {
    return [0, 30];
  }
  if (category === "largeStraight") {
    return [0, 40];
  }
  if (category === "yahtzee") {
    return [0, 50];
  }
  return Array.from({ length: 14 }, (_, index) => index * YAHTZEE_BONUS_STEP);
}

export function isAllowedYahtzeeScore(category: YahtzeeScoreCategory, value: number): boolean {
  return allowedYahtzeeScores(category).includes(value);
}

export function upperTotal(scores: YahtzeeScores): number {
  return YAHTZEE_UPPER_CATEGORIES.reduce((sum, category) => sum + (scores[category] ?? 0), 0);
}

export function upperComplete(scores: YahtzeeScores): boolean {
  return YAHTZEE_UPPER_CATEGORIES.every((category) => scores[category] !== undefined);
}

export function upperBonus(scores: YahtzeeScores): number {
  return upperTotal(scores) >= YAHTZEE_UPPER_BONUS_THRESHOLD ? YAHTZEE_UPPER_BONUS : 0;
}

export function lowerTotal(scores: YahtzeeScores): number {
  return YAHTZEE_LOWER_CATEGORIES.reduce((sum, category) => sum + (scores[category] ?? 0), 0);
}

export function grandTotal(scores: YahtzeeScores): number {
  return upperTotal(scores) + upperBonus(scores) + lowerTotal(scores);
}

export function cardComplete(scores: YahtzeeScores): boolean {
  return YAHTZEE_SCORE_CATEGORIES.every((category) => scores[category] !== undefined);
}

export function emptyYahtzeeScores(): YahtzeeScores {
  return {};
}

export { isGameCode, normalizeGameCode };
