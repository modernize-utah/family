import {
  MINDREADER_PAIRS,
  MINDREADER_PLAYER_COLORS,
  clampCenter,
  isGameCode,
  normalizeGameCode,
  playerColor,
  scoreGuess,
  seededShuffle,
} from "@/lib/mindreader";

describe("mindreader rules", () => {
  it("normalizes join codes", () => {
    expect(normalizeGameCode(" abcd ")).toBe("ABCD");
    expect(isGameCode("wxyz")).toBe(true);
    expect(isGameCode("ab1d")).toBe(false);
  });

  it("scores the 1-2-3-4-3-2-1 window", () => {
    expect(scoreGuess(50, 50)).toBe(4);
    expect(scoreGuess(50, 51.4)).toBe(4);
    expect(scoreGuess(50, 53)).toBe(3);
    expect(scoreGuess(50, 56)).toBe(2);
    expect(scoreGuess(50, 59)).toBe(1);
    expect(scoreGuess(50, 61)).toBe(0);
  });

  it("keeps targets on the half circle", () => {
    expect(clampCenter(-4)).toBe(0);
    expect(clampCenter(0)).toBe(0);
    expect(clampCenter(100)).toBe(100);
    expect(clampCenter(140)).toBe(100);
  });

  it("assigns a stable color from join order", () => {
    expect(playerColor(1)).toBe(MINDREADER_PLAYER_COLORS[0]);
    expect(playerColor(2)).toBe(MINDREADER_PLAYER_COLORS[1]);
    expect(playerColor(1)).toBe(playerColor(1));
  });

  it("shuffles the same seed the same way", () => {
    const items = ["a", "b", "c", "d", "e"];
    expect(seededShuffle(items, "round-1")).toEqual(seededShuffle(items, "round-1"));
    const orders = new Set(["a", "b", "c", "d", "e", "f"].map((seed) => seededShuffle(items, seed).join("")));
    expect(orders.size).toBeGreaterThan(1);
  });

  it("offers distinct opposite pairs", () => {
    expect(MINDREADER_PAIRS.length).toBeGreaterThanOrEqual(30);
    expect(new Set(MINDREADER_PAIRS.map((pair) => pair.join("/"))).size).toBe(MINDREADER_PAIRS.length);
    expect(MINDREADER_PAIRS.every(([left, right]) => left !== right && left.length > 2 && right.length > 2)).toBe(true);
  });
});
