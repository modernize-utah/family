import {
  LABEL_MAX,
  LIST_ITEM_MAX,
  LIST_MAX_ITEMS,
  isVisibility,
  type Visibility,
} from "@/server/privacy/constants";

export const FAVORITE_KINDS = ["ranked", "unranked", "single"] as const;
export type FavoriteKind = (typeof FAVORITE_KINDS)[number];

export const FAVORITE_KIND_LABELS: Record<FavoriteKind, string> = {
  ranked: "Ranked list",
  unranked: "Unranked list",
  single: "Single item",
};

export const FAVORITE_SENTIMENTS = ["like", "dislike"] as const;
export type FavoriteSentiment = (typeof FAVORITE_SENTIMENTS)[number];

export const FAVORITE_TITLE_MAX = LABEL_MAX;
export const FAVORITE_ITEM_MAX = LIST_ITEM_MAX;
export const FAVORITE_MAX_ITEMS = LIST_MAX_ITEMS;
export const FAVORITE_PREFERENCE_MAX = 1000;
export const FAVORITE_LINK_MAX = 2000;

export type FavoriteItem = {
  id: string;
  name: string;
  link: string | null;
  imageUrl: string | null;
};

export type Favorite = {
  id: string;
  personId: string;
  title: string;
  kind: FavoriteKind;
  visibility: Visibility;
  preference: string;
  retiredAt: string | null;
  likes: FavoriteItem[];
  dislikes: FavoriteItem[];
  createdAt: string;
  updatedAt: string;
};

export type FavoriteItemInput = {
  id?: string;
  name: string;
  link?: string | null;
};

export type FavoriteInput = {
  title: string;
  kind?: string;
  visibility?: string;
  preference?: string;
  likes?: FavoriteItemInput[];
  dislikes?: FavoriteItemInput[];
};

export type FavoriteDraftItem = { id?: string; name: string; link: string | null };

export type FavoriteDraft = {
  title: string;
  kind: FavoriteKind;
  visibility: Visibility;
  preference: string;
  likes: FavoriteDraftItem[];
  dislikes: FavoriteDraftItem[];
};

export class FavoriteInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FavoriteInputError";
  }
}

export function isFavoriteKind(value: string): value is FavoriteKind {
  return (FAVORITE_KINDS as readonly string[]).includes(value);
}

function text(value: unknown, label: string): string {
  if (value === undefined || value === null) {
    return "";
  }
  if (typeof value !== "string") {
    throw new FavoriteInputError(`${label} must be text`);
  }
  return value.replace(/\u0000/g, "").trim();
}

/** Returns a safe http(s) URL, null when blank, or throws for anything else. */
export function normalizeFavoriteLink(value: unknown): string | null {
  const raw = text(value, "Link");
  if (!raw) {
    return null;
  }
  if (raw.length > FAVORITE_LINK_MAX) {
    throw new FavoriteInputError(`Link must be ${FAVORITE_LINK_MAX} characters or fewer`);
  }
  if (/\s/.test(raw)) {
    throw new FavoriteInputError("Link cannot contain spaces");
  }
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^[^/:]+:\d+([/?#]|$)/.test(raw);
  let url: URL;
  try {
    url = new URL(hasScheme ? raw : `https://${raw.replace(/^\/\//, "")}`);
  } catch {
    throw new FavoriteInputError("Enter a valid link");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new FavoriteInputError("Link must start with http:// or https://");
  }
  if (!url.hostname.includes(".") || url.username || url.password) {
    throw new FavoriteInputError("Enter a valid link");
  }
  const href = url.toString();
  if (href.length > FAVORITE_LINK_MAX) {
    throw new FavoriteInputError(`Link must be ${FAVORITE_LINK_MAX} characters or fewer`);
  }
  return href;
}

export function favoriteLinkHost(link: string): string {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return link;
  }
}

function normalizeItems(items: unknown, label: string, seen: Set<string>): FavoriteDraftItem[] {
  if (items === undefined) {
    return [];
  }
  if (!Array.isArray(items)) {
    throw new FavoriteInputError(`${label} must be a list`);
  }
  if (items.length > FAVORITE_MAX_ITEMS) {
    throw new FavoriteInputError(`${label} can have at most ${FAVORITE_MAX_ITEMS} items`);
  }
  return items.map((item: unknown) => {
    if (!item || typeof item !== "object") {
      throw new FavoriteInputError("Each item needs a name");
    }
    const { id, name, link } = item as Record<string, unknown>;
    const cleanName = text(name, "Item name");
    if (!cleanName) {
      throw new FavoriteInputError("Each item needs a name");
    }
    if (cleanName.length > FAVORITE_ITEM_MAX) {
      throw new FavoriteInputError(`Item names must be ${FAVORITE_ITEM_MAX} characters or fewer`);
    }
    let cleanLink: string | null;
    try {
      cleanLink = normalizeFavoriteLink(link);
    } catch (error) {
      throw new FavoriteInputError(`${cleanName}: ${error instanceof Error ? error.message : "Enter a valid link"}`);
    }
    const cleanId = text(id, "Item ID");
    if (!cleanId) {
      return { name: cleanName, link: cleanLink };
    }
    if (seen.has(cleanId)) {
      throw new FavoriteInputError("The same item was listed twice");
    }
    seen.add(cleanId);
    return { id: cleanId, name: cleanName, link: cleanLink };
  });
}

export function normalizeFavorite(input: FavoriteInput): FavoriteDraft {
  const title = text(input.title, "Title");
  if (!title) {
    throw new FavoriteInputError("Title is required");
  }
  if (title.length > FAVORITE_TITLE_MAX) {
    throw new FavoriteInputError(`Title must be ${FAVORITE_TITLE_MAX} characters or fewer`);
  }
  const kind = input.kind ?? "unranked";
  if (typeof kind !== "string" || !isFavoriteKind(kind)) {
    throw new FavoriteInputError("Format must be ranked, unranked, or single");
  }
  const visibility = input.visibility ?? "immediate";
  if (typeof visibility !== "string" || !isVisibility(visibility)) {
    throw new FavoriteInputError("Visibility must be public, immediate, extended, or private");
  }
  const preference = text(input.preference, "Preference");
  if (preference.length > FAVORITE_PREFERENCE_MAX) {
    throw new FavoriteInputError(`Preference must be ${FAVORITE_PREFERENCE_MAX} characters or fewer`);
  }
  const seen = new Set<string>();
  const likes = normalizeItems(input.likes, "Likes", seen);
  const dislikes = normalizeItems(input.dislikes, "Dislikes", seen);
  if (kind === "single" && likes.length > 1) {
    throw new FavoriteInputError("A single-item favorite can have only one liked item");
  }
  if (likes.length === 0 && dislikes.length === 0 && !preference) {
    throw new FavoriteInputError("Add at least one item or a preference");
  }
  return { title, kind, visibility, preference, likes, dislikes };
}

export function favoriteSummary(favorite: Pick<Favorite, "likes" | "dislikes">): string {
  const likes = favorite.likes.length;
  if (likes > 0) {
    return `${likes} ${likes === 1 ? "item" : "items"}`;
  }
  const dislikes = favorite.dislikes.length;
  if (dislikes > 0) {
    return `${dislikes} ${dislikes === 1 ? "dislike" : "dislikes"}`;
  }
  return "Preference";
}

export function favoriteMatches(favorite: Favorite, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return true;
  }
  return [favorite.title, favorite.preference, ...[...favorite.likes, ...favorite.dislikes].map((item) => item.name)].some(
    (value) => value.toLowerCase().includes(needle),
  );
}
