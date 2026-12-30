import { InterestInputError, interestMatches, normalizeInterest, type Interest } from "@/lib/interests";

const sample: Interest = {
  id: "i1",
  personId: "p1",
  kind: "interested",
  name: "Reading",
  description: "Fantasy novels by Le Guin",
  level: 4,
  visibility: "immediate",
  createdAt: "",
  updatedAt: "",
};

it("normalizes a valid interest", () => {
  expect(
    normalizeInterest({
      kind: "interested",
      name: "  Reading  ",
      description: " Fantasy novels ",
      level: 4,
    }),
  ).toEqual({
    kind: "interested",
    name: "Reading",
    description: "Fantasy novels",
    level: 4,
    visibility: "immediate",
  });
});

it("accepts a not-interested entry and a numeric level sent as text", () => {
  expect(normalizeInterest({ kind: "not_interested", name: "Math", description: "Algebra", level: "5" as unknown as number, visibility: "private" })).toMatchObject({
    kind: "not_interested",
    name: "Math",
    level: 5,
    visibility: "private",
  });
});

it("rejects missing names, bad kinds, and levels outside 1 to 5", () => {
  expect(() => normalizeInterest({ kind: "interested", name: " ", level: 3 })).toThrow(InterestInputError);
  expect(() => normalizeInterest({ kind: "maybe", name: "Reading", level: 3 })).toThrow("Kind must be interested or not_interested");
  expect(() => normalizeInterest({ kind: "interested", name: "Reading", level: 0 })).toThrow("Level must be a whole number from 1 to 5");
  expect(() => normalizeInterest({ kind: "interested", name: "Reading", level: 6 })).toThrow("Level must be a whole number from 1 to 5");
});

it("matches name, description, and level labels", () => {
  expect(interestMatches(sample, "leguin")).toBe(false);
  expect(interestMatches(sample, "le guin")).toBe(true);
  expect(interestMatches(sample, "passionate")).toBe(true);
  expect(interestMatches(sample, "interested in")).toBe(true);
});
