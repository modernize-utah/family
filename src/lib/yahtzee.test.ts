import {
  allowedYahtzeeScores,
  cardComplete,
  grandTotal,
  isAllowedYahtzeeScore,
  parseYahtzeeCard,
  upperBonus,
  upperTotal,
  yahtzeeFirstName,
  yahtzeePath,
} from "@/lib/yahtzee";

describe("yahtzee scoring", () => {
  it("builds a play path from a 4-letter code", () => {
    expect(yahtzeePath(" abcd ")).toBe("/games/yahtzee/ABCD");
  });

  it("uses the first name for family players", () => {
    expect(yahtzeeFirstName({ givenName: "Cambry", displayName: "Cambry Baddley" })).toBe("Cambry");
    expect(yahtzeeFirstName({ givenName: "", displayName: "Uncle Bob" })).toBe("Uncle");
  });

  it("accepts only legal box scores", () => {
    expect(isAllowedYahtzeeScore("fives", 20)).toBe(true);
    expect(isAllowedYahtzeeScore("fives", 21)).toBe(false);
    expect(isAllowedYahtzeeScore("fullHouse", 25)).toBe(true);
    expect(isAllowedYahtzeeScore("fullHouse", 30)).toBe(false);
    expect(isAllowedYahtzeeScore("yahtzeeBonus", 200)).toBe(true);
    expect(allowedYahtzeeScores("aces")).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("adds the upper bonus and grand total", () => {
    const scores = { aces: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18, yahtzee: 50, chance: 22 };
    expect(upperTotal(scores)).toBe(63);
    expect(upperBonus(scores)).toBe(35);
    expect(grandTotal(scores)).toBe(170);
    expect(cardComplete(scores)).toBe(false);
  });

  it("ignores invalid stored card values", () => {
    expect(
      parseYahtzeeCard({
        player_1: { aces: 2, nope: 9, twos: "4" },
        player_2: null,
      }),
    ).toEqual({ player_1: { aces: 2 } });
  });
});
