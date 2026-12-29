import { profileColorOrNull } from "@/lib/person-avatar";

export const MAX_PALETTE_COLORS = 30;
export const MAX_PALETTE_NOTES = 2000;
export const MAX_COLOR_NAME = 40;
export const MAX_PALETTE_BYTES = 32 * 1024;
export const SUGGESTION_COUNT = 6;
export const MAX_PREVIOUS_SUGGESTIONS = 30;

export type PaletteColor = { hex: string; name: string };
export type Palette = { likes: PaletteColor[]; dislikes: PaletteColor[]; notes: string };
export type PaletteList = "likes" | "dislikes";

export type ColorSuggestion = PaletteColor & { reason: string };
export type PaletteSuggestions = {
  /** "ai" when a model wrote them, "computed" when color theory did. */
  source: "ai" | "computed";
  suggestions: ColorSuggestion[];
  /** Shown in place of suggestions when the request needs a different response. */
  notice: string | null;
};

export const EMPTY_PALETTE: Palette = { likes: [], dislikes: [], notes: "" };

type Family =
  | "red" | "orange" | "yellow" | "green" | "teal" | "blue" | "purple" | "pink"
  | "brown" | "beige" | "white" | "gray" | "black";

type NamedColor = PaletteColor & { family: Family };

const named = (family: Family, entries: Array<[string, string]>): NamedColor[] =>
  entries.map(([name, hex]) => ({ name, hex, family }));

/** Colors offered in the picker, in color-wheel order. */
const PRESETS: NamedColor[] = [
  ...named("red", [["Crimson", "#c8102e"], ["Cherry", "#e63946"], ["Brick", "#a23b2c"], ["Burgundy", "#6d1a36"]]),
  ...named("orange", [["Coral", "#ff7f6b"], ["Terracotta", "#c8643b"], ["Tangerine", "#f28500"], ["Rust", "#a64b2a"]]),
  ...named("yellow", [["Mustard", "#d4a017"], ["Gold", "#e6b422"], ["Lemon", "#f7e04b"], ["Butter", "#f6e7a1"]]),
  ...named("green", [["Olive", "#6b7a2a"], ["Sage", "#9caf88"], ["Emerald", "#0f9d58"], ["Forest", "#2d5a3d"]]),
  ...named("teal", [["Mint", "#a8e6cf"], ["Turquoise", "#1fb5b0"], ["Teal", "#0f766e"], ["Deep teal", "#134e5e"]]),
  ...named("blue", [["Sky", "#87ceeb"], ["Denim", "#4a6fa5"], ["Cobalt", "#1f4fd1"], ["Navy", "#1f2f54"]]),
  ...named("purple", [["Lavender", "#b9a7e0"], ["Violet", "#7c4dcc"], ["Plum", "#6e3b6e"], ["Eggplant", "#3f2a4d"]]),
  ...named("pink", [["Blush", "#f4c2c2"], ["Rose", "#d98a9e"], ["Hot pink", "#e83e8c"], ["Berry", "#a3245e"]]),
  ...named("brown", [["Camel", "#c19a6b"], ["Chocolate", "#5c3a21"]]),
  ...named("beige", [["Sand", "#dcc7a1"], ["Cream", "#f3e9d2"]]),
  ...named("white", [["White", "#fafafa"]]),
  ...named("gray", [["Silver", "#c0c4c8"], ["Charcoal", "#3d4148"]]),
  ...named("black", [["Black", "#151515"]]),
];

/** Extra shades used to name custom colors and to suggest pairings. */
const EXTRA: NamedColor[] = [
  ...named("red", [["Tomato", "#e4572e"], ["Oxblood", "#4a1219"], ["Watermelon", "#ef5d6f"]]),
  ...named("orange", [["Peach", "#f6b48f"], ["Apricot", "#f4a261"], ["Copper", "#b87333"], ["Burnt orange", "#cc5500"]]),
  ...named("yellow", [["Ochre", "#c08a2e"], ["Marigold", "#f2a900"], ["Chartreuse", "#b5cc18"]]),
  ...named("green", [["Moss", "#7d8c4a"], ["Fern", "#4f7942"], ["Lime", "#7ed321"], ["Pistachio", "#c5d8a4"], ["Pine", "#1e4d3f"], ["Jade", "#00a86b"]]),
  ...named("teal", [["Seafoam", "#8fd3c1"], ["Aqua", "#4fd1d9"], ["Petrol", "#1d6a7a"]]),
  ...named("blue", [["Powder blue", "#b6d0e2"], ["Cerulean", "#2a7fba"], ["Steel blue", "#5b7c99"], ["Periwinkle", "#8c9eea"], ["Indigo", "#3f3d99"], ["Azure", "#1e90ff"]]),
  ...named("purple", [["Lilac", "#d3b8e6"], ["Mauve", "#a77b9a"], ["Amethyst", "#9966cc"], ["Grape", "#5b2c83"]]),
  ...named("pink", [["Dusty rose", "#c08081"], ["Magenta", "#c2187a"], ["Fuchsia", "#d633c4"], ["Raspberry", "#c2185b"], ["Salmon", "#f28b82"]]),
  ...named("brown", [["Cognac", "#9a463d"], ["Tan", "#d2b48c"], ["Espresso", "#3c2a21"], ["Taupe", "#8b7d6b"]]),
  ...named("beige", [["Ivory", "#fbf6e9"], ["Oatmeal", "#e3d8c3"], ["Khaki", "#b8a67a"]]),
  ...named("gray", [["Slate", "#64748b"], ["Stone", "#9a9a92"], ["Dove gray", "#dcdcdc"]]),
];

const CATALOG = [...PRESETS, ...EXTRA];

export const PALETTE_PRESETS: PaletteColor[] = PRESETS.map(({ hex, name }) => ({ hex, name }));

export const normalizeHex = (value: unknown): string | null =>
  typeof value === "string" ? profileColorOrNull(value.trim()) : null;

// Color math

type Lab = [number, number, number];

const toRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Lab;
const toHex = (rgb: Lab) =>
  `#${rgb.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, "0")).join("")}`;

function toOklab(hex: string): Lab {
  const [r, g, b] = toRgb(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as Lab;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Perceptual distance between two colors. */
export function colorDistance(a: string, b: string): number {
  const [x, y] = [toOklab(a), toOklab(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

const chroma = (hex: string) => {
  const [, a, b] = toOklab(hex);
  return Math.hypot(a, b);
};
const lightness = (hex: string) => toOklab(hex)[0];
const isNeutral = (hex: string) => chroma(hex) < 0.045;

function toHsl(hex: string): Lab {
  const [r, g, b] = toRgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function fromHsl(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + (((h % 360) + 360) % 360) / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return toHex([f(0), f(8), f(4)]);
}

function nearest(hex: string, pool: NamedColor[] = CATALOG): NamedColor | null {
  let best: NamedColor | null = null;
  let bestDistance = Infinity;
  for (const color of pool) {
    const distance = colorDistance(hex, color.hex);
    if (distance < bestDistance) {
      best = color;
      bestDistance = distance;
    }
  }
  return best;
}

/** The closest familiar name for any color. */
export const colorName = (hex: string): string => nearest(hex)?.name ?? hex;

// Validation

export class PaletteInputError extends Error {}

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const cleanText = (value: string, max: number) => value.replace(/\s+/g, " ").trim().slice(0, max).trim();

function parseColors(value: unknown): PaletteColor[] {
  if (!Array.isArray(value)) {
    throw new PaletteInputError("Colors must be a list");
  }
  if (value.length > MAX_PALETTE_COLORS) {
    throw new PaletteInputError(`Each list can hold up to ${MAX_PALETTE_COLORS} colors`);
  }
  const seen = new Set<string>();
  const colors: PaletteColor[] = [];
  for (const item of value) {
    const hex = normalizeHex(isObject(item) ? item.hex : item);
    if (!hex) {
      throw new PaletteInputError("Colors must be written as #rrggbb");
    }
    const name = isObject(item) ? item.name : undefined;
    if (name !== undefined && name !== null && typeof name !== "string") {
      throw new PaletteInputError("Color names must be text");
    }
    if (!seen.has(hex)) {
      seen.add(hex);
      colors.push({ hex, name: cleanText(name ?? "", MAX_COLOR_NAME) || colorName(hex) });
    }
  }
  return colors;
}

/** Validates input. Omitted fields keep their value from `current`. */
export function parsePalette(input: unknown, current: Palette = EMPTY_PALETTE): Palette {
  if (!isObject(input)) {
    throw new PaletteInputError("invalid request");
  }
  const likes = input.likes === undefined ? current.likes : parseColors(input.likes);
  const dislikes = input.dislikes === undefined ? current.dislikes : parseColors(input.dislikes);
  const notes = input.notes === undefined ? current.notes : input.notes;
  if (typeof notes !== "string") {
    throw new PaletteInputError("Notes must be text");
  }
  if (notes.length > MAX_PALETTE_NOTES) {
    throw new PaletteInputError(`Notes can be up to ${MAX_PALETTE_NOTES} characters`);
  }
  const both = likes.find((color) => dislikes.some((other) => other.hex === color.hex));
  if (both) {
    throw new PaletteInputError(`${both.name} can't be in both lists`);
  }
  return { likes, dislikes, notes: notes.replace(/\0/g, "").trim() };
}

export function parsePreviousSuggestions(value: unknown): string[] {
  return Array.isArray(value)
    ? value.slice(-MAX_PREVIOUS_SUGGESTIONS).flatMap((item) => normalizeHex(item) ?? [])
    : [];
}

export const hasPaletteInput = (palette: Palette) =>
  palette.likes.length > 0 || palette.dislikes.length > 0 || palette.notes.trim().length > 0;

/** Adds a color to one list, moving it out of the other. */
export function addPaletteColor(palette: Palette, list: PaletteList, color: PaletteColor): Palette {
  if (palette[list].some((item) => item.hex === color.hex) || palette[list].length >= MAX_PALETTE_COLORS) {
    return palette;
  }
  const other: PaletteList = list === "likes" ? "dislikes" : "likes";
  return {
    ...palette,
    [list]: [...palette[list], { hex: color.hex, name: color.name }],
    [other]: palette[other].filter((item) => item.hex !== color.hex),
  };
}

// Suggestions

const NEAR_DISLIKE = 0.08;
const NEAR_LIKE = 0.05;
const NEAR_SUGGESTION = 0.06;

const near = (hex: string, others: string[], limit: number) => others.some((other) => colorDistance(hex, other) < limit);

/** Drops invalid colors and any too close to the person's dislikes, likes, or each other. */
export function filterSuggestions(candidates: unknown[], palette: Palette): ColorSuggestion[] {
  const dislikes = palette.dislikes.map((c) => c.hex);
  const likes = palette.likes.map((c) => c.hex);
  const kept: ColorSuggestion[] = [];
  for (const item of candidates) {
    if (kept.length >= SUGGESTION_COUNT) break;
    if (!isObject(item)) continue;
    const hex = normalizeHex(item.hex);
    if (!hex || near(hex, dislikes, NEAR_DISLIKE) || near(hex, likes, NEAR_LIKE)) continue;
    if (near(hex, kept.map((c) => c.hex), NEAR_SUGGESTION)) continue;
    kept.push({
      hex,
      name: (typeof item.name === "string" && cleanText(item.name, MAX_COLOR_NAME)) || colorName(hex),
      reason: typeof item.reason === "string" ? cleanText(item.reason, 160) : "",
    });
  }
  return kept;
}

const FAMILY_WORDS: Record<Family, string> = {
  red: "reds?|crimson|burgundy|maroon|scarlet",
  orange: "oranges?|coral|rust|terracotta|peach",
  yellow: "yellows?|mustard|gold|golden",
  green: "greens?|olive|sage|emerald",
  teal: "teals?|turquoise|aqua|mint",
  blue: "blues?|navy|cobalt|denim|indigo",
  purple: "purples?|lavender|violet|plum|lilac",
  pink: "pinks?|magenta|fuchsia|rose|blush",
  brown: "browns?|tan|camel",
  beige: "beiges?|cream|ivory|khaki",
  white: "whites?",
  gray: "gr[ae]ys?|silver|charcoal",
  black: "blacks?",
};

const NEGATIVE = /\b(no|not|never|avoid\w*|hat(e|es|ing)|dislik\w*|don'?t|doesn'?t|can'?t|cannot|won'?t|without|except|steer clear|stay away|skip|less|ugly|clash\w*)\b/;
const POSITIVE = /\b(like|likes|love|loves|prefer\w*|enjoy\w*|favou?rite\w*|want|adore)\b/;

const STYLES: Array<{ words: RegExp; fits: (hex: string) => boolean }> = [
  { words: /\b(muted|soft|subtle|dusty|earthy|earth tones?|natural|subdued|calm)\b/, fits: (h) => chroma(h) < 0.12 },
  { words: /\b(bright|bold|vivid|vibrant|neon|saturated|loud)\b/, fits: (h) => chroma(h) > 0.14 },
  { words: /\b(pastels?|light|pale)\b/, fits: (h) => lightness(h) > 0.75 },
  { words: /\b(dark|deep|rich|jewel)\b/, fits: (h) => lightness(h) < 0.55 },
  { words: /\bwarm\b/, fits: (h) => isNeutral(h) || toHsl(h)[0] < 70 || toHsl(h)[0] > 330 },
  { words: /\b(cool|cold)\b/, fits: (h) => isNeutral(h) || (toHsl(h)[0] > 120 && toHsl(h)[0] < 320) },
  { words: /\bneutrals?\b/, fits: (h) => chroma(h) < 0.07 },
];

/** A rough reading of free-text notes for when no model is available. */
function readNotes(notes: string) {
  const liked = new Set<Family>();
  const disliked = new Set<Family>();
  const wanted: Array<(hex: string) => boolean> = [];
  const unwanted: Array<(hex: string) => boolean> = [];
  for (const sentence of notes.toLowerCase().replace(/[’]/g, "'").split(/[.!?;\n]|\bbut\b|\bhowever\b/)) {
    let negative = false;
    for (const clause of sentence.split(/,|\band\b|\bor\b/)) {
      if (NEGATIVE.test(clause)) negative = true;
      else if (POSITIVE.test(clause)) negative = false;
      for (const [family, words] of Object.entries(FAMILY_WORDS) as Array<[Family, string]>) {
        if (new RegExp(`\\b(${words})\\b`).test(clause)) (negative ? disliked : liked).add(family);
      }
      for (const style of STYLES) {
        if (style.words.test(clause)) (negative ? unwanted : wanted).push(style.fits);
      }
    }
  }
  return { liked, disliked, wanted, unwanted };
}

const HARMONIES: Array<{ turn: number; reason: (name: string) => string }> = [
  { turn: 180, reason: (n) => `Sits opposite ${n} on the color wheel for lively contrast.` },
  { turn: 150, reason: (n) => `A softer contrast that balances ${n}.` },
  { turn: 210, reason: (n) => `A softer contrast that balances ${n}.` },
  { turn: 120, reason: (n) => `Adds energy alongside ${n}.` },
  { turn: 240, reason: (n) => `Adds energy alongside ${n}.` },
  { turn: 35, reason: (n) => `A close neighbor of ${n} for a calm, blended look.` },
  { turn: -35, reason: (n) => `A close neighbor of ${n} for a calm, blended look.` },
];

const byName = (name: string) => CATALOG.find((c) => c.name === name)!;
const NEUTRAL_PAIRS = ["Cream", "Charcoal", "Camel", "Ivory", "Slate", "Navy", "Oatmeal", "Taupe"].map(byName);
const STARTERS = ["Teal", "Terracotta", "Navy", "Sage", "Mustard", "Dusty rose", "Denim", "Olive", "Plum", "Coral", "Forest", "Cobalt"].map(byName);

/** Suggests pairings from color-wheel harmonies. `previous` colors are skipped while others remain. */
export function computeSuggestions(palette: Palette, previous: string[] = []): ColorSuggestion[] {
  const notes = readNotes(palette.notes);
  const allowed = CATALOG.filter(
    (c) => !notes.disliked.has(c.family) && !notes.unwanted.some((fits) => fits(c.hex)) &&
      filterSuggestions([c], palette).length > 0,
  );
  const styled = notes.wanted.length ? allowed.filter((c) => notes.wanted.some((fits) => fits(c.hex))) : allowed;
  const fresh = (pool: NamedColor[]) => pool.filter((c) => !near(c.hex, previous, NEAR_LIKE));
  // Relax the optional preferences before giving up.
  const pool = [fresh(styled), fresh(allowed), styled, allowed].find((p) => p.length >= SUGGESTION_COUNT) ?? allowed;
  const inPool = new Set(pool);
  const colorful = pool.filter((c) => !isNeutral(c.hex));

  const seeds: PaletteColor[] = palette.likes.length
    ? palette.likes
    : [...notes.liked].flatMap((family) => PRESETS.find((c) => c.family === family) ?? []);

  const lists: ColorSuggestion[][] = seeds.map((seed) => {
    const name = seed.name.toLowerCase();
    const [h, s, l] = toHsl(seed.hex);
    const pick = (target: string, from: NamedColor[], reason: string): ColorSuggestion[] => {
      const match = nearest(target, from);
      return match ? [{ hex: match.hex, name: match.name, reason }] : [];
    };
    const neutrals = NEUTRAL_PAIRS.filter((c) => inPool.has(c));
    const neutral = pick(fromHsl(35, 0.2, l > 0.5 ? 0.25 : 0.88), neutrals, `A grounding neutral that lets ${name} stand out.`);
    if (isNeutral(seed.hex)) {
      return STARTERS.filter((c) => inPool.has(c)).map((c) => ({ hex: c.hex, name: c.name, reason: `A rich accent against ${name}.` }));
    }
    const harmonies = HARMONIES.flatMap(({ turn, reason }) =>
      pick(fromHsl(h + turn, Math.min(0.7, Math.max(0.35, s)), Math.min(0.65, Math.max(0.35, l))), colorful, reason(name)).map((c) => {
        const off = Math.abs(((toHsl(c.hex)[0] - (h + turn)) % 360 + 540) % 360 - 180);
        return off > 25 ? { ...c, reason: `Pairs well with ${name}.` } : c;
      }),
    );
    return [...harmonies.slice(0, 2), ...neutral, ...harmonies.slice(2)];
  });

  const ordered: ColorSuggestion[] = [];
  const longest = Math.max(0, ...lists.map((list) => list.length));
  for (let i = 0; i < longest; i++) {
    for (const list of lists) if (list[i]) ordered.push(list[i]);
  }
  const mentioned = pool.filter((c) => notes.liked.has(c.family));
  const rest = [...mentioned, ...STARTERS.filter((c) => inPool.has(c)), ...pool].map((c) => ({
    hex: c.hex,
    name: c.name,
    reason: notes.liked.has(c.family) || (notes.wanted.length && styled.includes(c))
      ? "Matches what you described in your notes."
      : "A versatile color to build around.",
  }));
  return filterSuggestions([...ordered, ...rest], palette);
}
