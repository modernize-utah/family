import { MINDREADER_PAIRS, clampCenter, isGameCode, normalizeGameCode, scoreGuess } from "@/lib/mindreader";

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
    expect(clampCenter(0)).toBe(10);
    expect(clampCenter(100)).toBe(90);
  });

  it("offers distinct opposite pairs", () => {
    expect(MINDREADER_PAIRS.length).toBeGreaterThanOrEqual(30);
    expect(new Set(MINDREADER_PAIRS.map((pair) => pair.join("/"))).size).toBe(MINDREADER_PAIRS.length);
    expect(MINDREADER_PAIRS.every(([left, right]) => left !== right && left.length > 2 && right.length > 2)).toBe(true);
  });
});
