import {
  adjectivesReady,
  cleanWord,
  drawTriples,
  scoreAuthorGuess,
  scoreVotes,
} from "@/lib/fitword";

describe("fitword rules", () => {
  it("draws unique adjective triples", () => {
    const drawn = drawTriples(3, () => 0.2);
    expect(drawn).toHaveLength(3);
    expect(new Set(drawn.map((triple) => triple.join("-"))).size).toBe(3);
  });

  it("scores votes, winner bonus, ties, and rejects self-votes", () => {
    const answers = [
      { answerId: "a1", authorId: "p1" },
      { answerId: "a2", authorId: "p2" },
      { answerId: "a3", authorId: "p3" },
    ];
    const scored = scoreVotes(answers, [
      { answerId: "a1", voterId: "p2" },
      { answerId: "a1", voterId: "p3" },
      { answerId: "a2", voterId: "p1" },
      { answerId: "a1", voterId: "p1" },
    ]);
    expect(scored.votesByAnswer.a1).toBe(2);
    expect(scored.pointsByAuthor.p1).toBe(3);
    expect(scored.pointsByAuthor.p2).toBe(1);
    expect(scored.winningAnswerIds).toEqual(["a1"]);

    const tied = scoreVotes(answers, [
      { answerId: "a1", voterId: "p2" },
      { answerId: "a2", voterId: "p1" },
    ]);
    expect(tied.winningAnswerIds.sort()).toEqual(["a1", "a2"]);
    expect(tied.pointsByAuthor.p1).toBe(2);
    expect(tied.pointsByAuthor.p2).toBe(2);
  });

  it("scores author guesses and cleans words", () => {
    expect(scoreAuthorGuess("p1", "p1")).toBe(1);
    expect(scoreAuthorGuess("p1", "p2")).toBe(0);
    expect(cleanWord("  slime   mold ")).toBe("slime mold");
    expect(adjectivesReady("Slimy", "Weird", "Red")).toBe(true);
    expect(adjectivesReady("Slimy", "", "Red")).toBe(false);
  });
});
