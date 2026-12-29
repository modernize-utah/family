import {
  addPaletteColor,
  colorDistance,
  colorName,
  computeSuggestions,
  EMPTY_PALETTE,
  filterSuggestions,
  PALETTE_PRESETS,
  parsePalette,
  SUGGESTION_COUNT,
} from "@/lib/palette";

const navy = { hex: "#1f2f54", name: "Navy" };
const orange = { hex: "#f28500", name: "Tangerine" };

describe("palette input", () => {
  it("normalizes colors and keeps omitted fields", () => {
    const parsed = parsePalette({ likes: ["#1F2F54", navy] }, { ...EMPTY_PALETTE, notes: "hi" });
    expect(parsed).toEqual({ likes: [navy], dislikes: [], notes: "hi" });
  });

  it("rejects bad input", () => {
    expect(() => parsePalette(null)).toThrow();
    expect(() => parsePalette({ likes: ["red"] })).toThrow("#rrggbb");
    expect(() => parsePalette({ likes: [navy], dislikes: [navy] })).toThrow("both lists");
    expect(() => parsePalette({ notes: "x".repeat(2001) })).toThrow();
  });

  it("moves a color between lists", () => {
    expect(addPaletteColor({ ...EMPTY_PALETTE, likes: [navy] }, "dislikes", navy)).toEqual({ likes: [], dislikes: [navy], notes: "" });
  });

  it("names every preset after itself", () => {
    for (const color of PALETTE_PRESETS) expect(colorName(color.hex)).toBe(color.name);
  });
});

describe("suggestions", () => {
  it("filters invalid, disliked, and repeated colors", () => {
    const kept = filterSuggestions(
      [{ hex: "nope" }, { hex: "#f38602" }, navy, { hex: "#0f9d58", name: "Emerald" }, { hex: "#109e59" }],
      { likes: [navy], dislikes: [orange], notes: "" },
    );
    expect(kept.map((c) => c.name)).toEqual(["Emerald"]);
  });

  it("computes pairings that avoid dislikes and vary on repeat", () => {
    const palette = { likes: [navy], dislikes: [orange], notes: "" };
    const first = computeSuggestions(palette);
    expect(first).toHaveLength(SUGGESTION_COUNT);
    for (const color of first) expect(colorDistance(color.hex, orange.hex)).toBeGreaterThanOrEqual(0.08);
    const second = computeSuggestions(palette, first.map((c) => c.hex));
    expect(second.some((c) => first.some((f) => f.hex === c.hex))).toBe(false);
  });

  it("works from notes or dislikes alone", () => {
    const fromNotes = computeSuggestions({ ...EMPTY_PALETTE, notes: "I love green but I hate pink, purple and red." });
    expect(fromNotes).toHaveLength(SUGGESTION_COUNT);
    expect(fromNotes.map((c) => c.name)).not.toEqual(expect.arrayContaining(["Plum"]));
    expect(computeSuggestions({ ...EMPTY_PALETTE, dislikes: [orange] })).toHaveLength(SUGGESTION_COUNT);
    expect(computeSuggestions({ ...EMPTY_PALETTE, likes: [{ hex: "#151515", name: "Black" }] })).toHaveLength(SUGGESTION_COUNT);
  });
});
