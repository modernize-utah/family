import { gamePlayPath, gameTypeLabel, isGameType } from "@/lib/games";

describe("game join paths", () => {
  it("routes a 4-letter code to the matching game", () => {
    expect(gamePlayPath("mindreader", " abcd ")).toBe("/games/mindreader/ABCD");
    expect(gamePlayPath("know-me", "wxyz")).toBe("/games/know-me/WXYZ");
    expect(gamePlayPath("fitword", "QWER")).toBe("/games/fitword/QWER");
    expect(gamePlayPath("yahtzee", "YZAB")).toBe("/games/yahtzee/YZAB");
  });

  it("rejects unknown games and invalid codes", () => {
    expect(gamePlayPath("chess", "ABCD")).toBeNull();
    expect(gamePlayPath("mindreader", "AB1D")).toBeNull();
    expect(isGameType("fitword")).toBe(true);
    expect(isGameType("yahtzee")).toBe(true);
    expect(isGameType("chess")).toBe(false);
  });

  it("labels each game type", () => {
    expect(gameTypeLabel("mindreader")).toBe("Mindreader");
    expect(gameTypeLabel("know-me")).toBe("Know Me?");
    expect(gameTypeLabel("fitword")).toBe("Fitword");
    expect(gameTypeLabel("yahtzee")).toBe("Yahtzee");
  });
});
