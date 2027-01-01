import {
  answersMatch,
  buildChoices,
  decoyUsesAnswerWord,
  drawObscurePrompts,
  fallbackDecoys,
  highestScalePlayerIds,
  knowMeDraftStorageKey,
  matchAnswerStyle,
  majorityPlayerIds,
  playerDecoysReady,
  scoreHighestPick,
  scoreMajorityPick,
  scoreRound1Guess,
  scoreWhoWrote,
  uniqueDecoys,
} from "@/lib/know-me";
import { KNOW_ME_OBSCURE } from "@/lib/know-me-prompts";

describe("know me rules", () => {
  it("draws unique obscure prompts", () => {
    const drawn = drawObscurePrompts(3, () => 0.2);
    expect(drawn).toHaveLength(9);
    expect(new Set(drawn.map((prompt) => prompt.key)).size).toBe(9);
    expect(KNOW_ME_OBSCURE.length).toBeGreaterThanOrEqual(120);
  });

  it("scores round 1, majority ties, highest-scale ties, and who-wrote", () => {
    expect(scoreRound1Guess("Kyoto", "kyoto")).toBe(1);
    expect(scoreRound1Guess("Kyoto", "Venice")).toBe(0);
    expect(majorityPlayerIds(["a", "b", "a", "b"])).toEqual(["a", "b"]);
    expect(scoreMajorityPick("b", ["a", "b", "a", "b"])).toBe(1);
    expect(scoreMajorityPick("c", ["a", "b", "a", "b"])).toBe(0);
    expect(highestScalePlayerIds([{ playerId: "a", value: 8 }, { playerId: "b", value: 8 }, { playerId: "c", value: 3 }])).toEqual([
      "a",
      "b",
    ]);
    expect(scoreHighestPick("a", [{ playerId: "a", value: 8 }, { playerId: "b", value: 8 }])).toBe(1);
    expect(scoreWhoWrote("p1", "p1")).toBe(1);
    expect(scoreWhoWrote("p1", "p2")).toBe(0);
  });

  it("builds four shuffled choices that include the true answer", () => {
    const decoys = uniqueDecoys("Kyoto", ["Kyoto", "Osaka", "Nara"], fallbackDecoys("visit-not-live", "Kyoto"));
    const choices = buildChoices("Kyoto", decoys, () => 0);
    expect(choices).toHaveLength(4);
    expect(choices.some((choice) => answersMatch(choice, "Kyoto"))).toBe(true);
    expect(new Set(choices.map((choice) => choice.toLowerCase())).size).toBe(4);
  });

  it("keeps three unused fallback decoys when the true answer matches a stored fallback", () => {
    const decoys = fallbackDecoys("passport-stamp", "Japan");
    expect(decoys).toHaveLength(3);
    expect(decoys.every((item) => !answersMatch(item, "Japan"))).toBe(true);
    expect(decoys.some((item) => item.startsWith("Another idea"))).toBe(false);
    expect(new Set(decoys.map((item) => item.toLowerCase())).size).toBe(3);
  });

  it("rejects generated decoys that reuse a distinctive word from the true answer", () => {
    expect(decoyUsesAnswerWord("The Grand Canyon", "A canyon hike")).toBe(true);
    expect(decoyUsesAnswerWord("The Grand Canyon", "Iceland")).toBe(false);
    const decoys = uniqueDecoys("Kyoto station", ["Kyoto tower", "Osaka", "Nara"], fallbackDecoys("visit-not-live", "Kyoto station"));
    expect(decoys.every((item) => !decoyUsesAnswerWord("Kyoto station", item))).toBe(true);
  });

  it("matches generated decoys to the player's capitalization and punctuation", () => {
    expect(matchAnswerStyle("quiet pancakes", "Hot Chocolate")).toBe("hot chocolate");
    expect(matchAnswerStyle("Quiet pancakes.", "hot chocolate")).toBe("Hot chocolate.");
    expect(playerDecoysReady("Kyoto", ["Osaka", "Nara", "Kobe"])).toBe(true);
    expect(playerDecoysReady("Kyoto", ["Osaka", "Kyoto", "Kobe"])).toBe(false);
    expect(knowMeDraftStorageKey("ab12", 2)).toBe("know-me:AB12:round:2");
  });
});
