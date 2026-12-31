import { isGameCode, normalizeGameCode } from "@/lib/mindreader";

export const FITWORD_MIN_PLAYERS = 2;
export const FITWORD_MAX_PLAYERS = 10;
export const FITWORD_PROMPTS_PER_ROUND = 3;
export const FITWORD_ROUNDS = 3;
export const FITWORD_DEFAULT_WRITE_SECONDS = 300;
export const FITWORD_DEFAULT_VOTE_SECONDS = 30;
export const FITWORD_WORD_MAX = 32;
export const FITWORD_ADJECTIVE_MAX = 24;
export const FITWORD_WRITE_SECONDS_MIN = 30;
export const FITWORD_WRITE_SECONDS_MAX = 900;
export const FITWORD_VOTE_SECONDS_MIN = 10;
export const FITWORD_VOTE_SECONDS_MAX = 120;
export const FITWORD_JUDGE_POINTS = 3;
export const FITWORD_ROUND3_VARIANTS = ["judge", "guess-author", "reverse", "targeted", "constraint"] as const;
export const FITWORD_CONSTRAINTS = ["food", "place", "made-up word"] as const;

export const FITWORD_TRIPLES: ReadonlyArray<readonly [string, string, string]> = [
  ["Slimy", "Weird", "Red"],
  ["Tiny", "Loud", "Yellow"],
  ["Ancient", "Sweet", "Cold"],
  ["Fluffy", "Dangerous", "Green"],
  ["Invisible", "Funny", "Round"],
  ["Broken", "Royal", "Blue"],
  ["Spicy", "Quiet", "Wooden"],
  ["Giant", "Shy", "Silver"],
  ["Sticky", "Brave", "Orange"],
  ["Frozen", "Magical", "Purple"],
  ["Rusty", "Gentle", "Square"],
  ["Wild", "Polite", "Golden"],
  ["Soggy", "Clever", "Pink"],
  ["Sharp", "Sleepy", "Black"],
  ["Hollow", "Lucky", "White"],
  ["Bumpy", "Fancy", "Brown"],
  ["Electric", "Cozy", "Gray"],
  ["Dusty", "Proud", "Teal"],
];

export const FITWORD_SEED_WORDS = [
  "Pickle",
  "Castle",
  "Thunder",
  "Pancake",
  "Robot",
  "Library",
  "Volcano",
  "Pillow",
  "Comet",
  "Sandwich",
  "Pirate",
  "Garden",
  "Mirror",
  "Dragon",
  "Bicycle",
  "Ocean",
  "Lantern",
  "Puzzle",
] as const;

export type FitwordPhase =
  | "lobby"
  | "write"
  | "answer"
  | "vote"
  | "judge"
  | "identify"
  | "reveal"
  | "finished";
export type FitwordStatus = "lobby" | "playing" | "finished" | "expired";
export type FitwordRound3Variant = (typeof FITWORD_ROUND3_VARIANTS)[number];
export type FitwordConstraint = (typeof FITWORD_CONSTRAINTS)[number];

export { isGameCode, normalizeGameCode };

export function fitwordPath(code: string): string {
  return `/games/fitword/${normalizeGameCode(code)}`;
}

export function isRound3Variant(value: string): value is FitwordRound3Variant {
  return FITWORD_ROUND3_VARIANTS.includes(value as FitwordRound3Variant);
}

export function cleanWord(value: string): string {
  return value.trim().replace(/\s+/g, " ").slice(0, FITWORD_WORD_MAX);
}

export function cleanAdjective(value: string): string {
  return value.trim().replace(/\s+/g, " ").slice(0, FITWORD_ADJECTIVE_MAX);
}

export function adjectivesReady(adjective1: string, adjective2: string, adjective3: string): boolean {
  return Boolean(cleanAdjective(adjective1) && cleanAdjective(adjective2) && cleanAdjective(adjective3));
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

export function drawTriples(count: number, random = Math.random): Array<[string, string, string]> {
  return shuffle(FITWORD_TRIPLES, random)
    .slice(0, Math.min(count, FITWORD_TRIPLES.length))
    .map((triple) => [triple[0], triple[1], triple[2]]);
}

export function drawSeedWords(count: number, random = Math.random): string[] {
  return shuffle(FITWORD_SEED_WORDS, random).slice(0, Math.min(count, FITWORD_SEED_WORDS.length));
}

export function constraintForSlot(slot: number): FitwordConstraint {
  return FITWORD_CONSTRAINTS[(Math.max(1, slot) - 1) % FITWORD_CONSTRAINTS.length] ?? "food";
}

export function voteSecondsTotal(promptCount: number, voteSeconds: number): number {
  return Math.max(0, promptCount) * voteSeconds;
}

export type VoteScoreInput = {
  answerId: string;
  authorId: string;
};

export type VoteScoreResult = {
  pointsByAuthor: Record<string, number>;
  votesByAnswer: Record<string, number>;
  winningAnswerIds: string[];
};

export function scoreVotes(answers: VoteScoreInput[], votes: Array<{ answerId: string; voterId: string }>): VoteScoreResult {
  const authors = new Map(answers.map((answer) => [answer.answerId, answer.authorId]));
  const votesByAnswer: Record<string, number> = {};
  const pointsByAuthor: Record<string, number> = {};
  for (const answer of answers) {
    votesByAnswer[answer.answerId] = 0;
    pointsByAuthor[answer.authorId] = pointsByAuthor[answer.authorId] ?? 0;
  }
  for (const vote of votes) {
    const authorId = authors.get(vote.answerId);
    if (!authorId || authorId === vote.voterId) {
      continue;
    }
    votesByAnswer[vote.answerId] = (votesByAnswer[vote.answerId] ?? 0) + 1;
    pointsByAuthor[authorId] = (pointsByAuthor[authorId] ?? 0) + 1;
  }
  const best = Math.max(0, ...Object.values(votesByAnswer));
  const winningAnswerIds =
    best > 0 ? answers.filter((answer) => (votesByAnswer[answer.answerId] ?? 0) === best).map((answer) => answer.answerId) : [];
  for (const answerId of winningAnswerIds) {
    const authorId = authors.get(answerId);
    if (authorId) {
      pointsByAuthor[authorId] = (pointsByAuthor[authorId] ?? 0) + 1;
    }
  }
  return { pointsByAuthor, votesByAnswer, winningAnswerIds };
}

export function scoreAuthorGuess(pickedPlayerId: string, authorId: string): number {
  return pickedPlayerId && pickedPlayerId === authorId ? 1 : 0;
}
