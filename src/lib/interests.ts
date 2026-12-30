import { LABEL_MAX, isVisibility, type Visibility } from "@/server/privacy/constants";

export const INTEREST_KINDS = ["interested", "not_interested"] as const;
export type InterestKind = (typeof INTEREST_KINDS)[number];

export const INTEREST_KIND_LABELS: Record<InterestKind, string> = {
  interested: "Interested In",
  not_interested: "Not Interested In",
};

export const INTEREST_LEVELS = [1, 2, 3, 4, 5] as const;
export type InterestLevel = (typeof INTEREST_LEVELS)[number];

export const INTEREST_LEVEL_LABELS: Record<InterestKind, Record<InterestLevel, string>> = {
  interested: {
    1: "Sometimes enjoy",
    2: "Enjoy",
    3: "Like a lot",
    4: "Passionate",
    5: "Might want to major in",
  },
  not_interested: {
    1: "Can handle",
    2: "Prefer to avoid",
    3: "Dislike",
    4: "Strongly dislike",
    5: "Loath",
  },
};

export const INTEREST_NAME_MAX = LABEL_MAX;
export const INTEREST_DESCRIPTION_MAX = 1000;
export const INTEREST_MAX_PER_KIND = 50;

export type Interest = {
  id: string;
  personId: string;
  kind: InterestKind;
  name: string;
  description: string;
  level: InterestLevel;
  visibility: Visibility;
  createdAt: string;
  updatedAt: string;
};

export type InterestInput = {
  kind: string;
  name: string;
  description?: string;
  level: number | string;
  visibility?: string;
};

export type InterestDraft = {
  kind: InterestKind;
  name: string;
  description: string;
  level: InterestLevel;
  visibility: Visibility;
};

export class InterestInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InterestInputError";
  }
}

export function isInterestKind(value: string): value is InterestKind {
  return (INTEREST_KINDS as readonly string[]).includes(value);
}

export function isInterestLevel(value: number): value is InterestLevel {
  return Number.isInteger(value) && value >= 1 && value <= 5;
}

function text(value: unknown, label: string): string {
  if (value === undefined || value === null) {
    return "";
  }
  if (typeof value !== "string") {
    throw new InterestInputError(`${label} must be text`);
  }
  return value.replace(/\u0000/g, "").trim();
}

export function interestLevelLabel(kind: InterestKind, level: InterestLevel): string {
  return INTEREST_LEVEL_LABELS[kind][level];
}

export function normalizeInterest(input: InterestInput): InterestDraft {
  const kind = input.kind;
  if (typeof kind !== "string" || !isInterestKind(kind)) {
    throw new InterestInputError("Kind must be interested or not_interested");
  }
  const name = text(input.name, "Name");
  if (!name) {
    throw new InterestInputError("Name is required");
  }
  if (name.length > INTEREST_NAME_MAX) {
    throw new InterestInputError(`Name must be ${INTEREST_NAME_MAX} characters or fewer`);
  }
  const description = text(input.description, "Description");
  if (description.length > INTEREST_DESCRIPTION_MAX) {
    throw new InterestInputError(`Description must be ${INTEREST_DESCRIPTION_MAX} characters or fewer`);
  }
  const level = typeof input.level === "string" && input.level.trim() !== "" ? Number(input.level) : input.level;
  if (typeof level !== "number" || !isInterestLevel(level)) {
    throw new InterestInputError("Level must be a whole number from 1 to 5");
  }
  const visibility = input.visibility ?? "immediate";
  if (typeof visibility !== "string" || !isVisibility(visibility)) {
    throw new InterestInputError("Visibility must be public, immediate, extended, or private");
  }
  return { kind, name, description, level, visibility };
}

export function interestMatches(interest: Interest, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return true;
  }
  return [interest.name, interest.description, INTEREST_KIND_LABELS[interest.kind], interestLevelLabel(interest.kind, interest.level)].some(
    (value) => value.toLowerCase().includes(needle),
  );
}

export function sameInterestName(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}
