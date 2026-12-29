import { approvalFields } from "./agent-view";

const item = (text: string, ...details: string[]) => ({ text, details });

it("shows a recipe as lists without internal fields", () => {
  const fields = approvalFields(
    "recipes_create",
    {
      confirmed: true,
      title: "Soup",
      baseServings: 8,
      ingredients: [{ amount: "1", unit: "cans", name: "black beans", note: "drained" }, { name: "salt", amount: "", unit: "", note: "" }, { name: "cumin", amount: "a pinch" }],
      instructions: ["Chop.", " ", "Simmer."],
      visibility: "immediate",
      sourceToken: "abc.def",
    },
    new Map(),
  );
  expect(fields).toEqual([
    { key: "title", label: "Title", text: "Soup" },
    { key: "baseServings", label: "Servings", text: "8" },
    { key: "ingredients", label: "Ingredients", ordered: false, items: [item("1 can black beans, drained"), item("salt"), item("a pinch cumin")] },
    { key: "instructions", label: "Instructions", ordered: true, items: [item("Chop."), item("Simmer.")] },
    { key: "visibility", label: "Visibility", text: "Immediate family" },
  ]);
});

it("keeps the details of other tools' inputs", () => {
  const names = new Map([["p1", "Ann"], ["p2", "Ben"]]);
  expect(approvalFields("turn_create", { confirmed: true, participantPersonIds: ["p1", "p2"], tags: [], slotNames: ["Left"] }, names)).toEqual([
    { key: "confirmed", label: "Confirmed", text: "Yes" },
    { key: "participantPersonIds", label: "Participants", ordered: true, items: [item("Ann"), item("Ben")] },
    { key: "tags", label: "Tags", text: "None" },
    { key: "slotNames", label: "Slot names", text: "Left" },
  ]);
  expect(approvalFields("favorites_update", { favoriteId: "f1", kind: "ranked", likes: [{ id: "i1", name: "Lego", link: "https://e.test" }, { name: "Kites", link: null }] }, names)).toEqual([
    { key: "favoriteId", label: "Favorite", text: "f1" },
    { key: "kind", label: "Kind", text: "ranked" },
    { key: "likes", label: "Likes", ordered: true, items: [item("Lego", "Link: https://e.test"), item("Kites")] },
  ]);
  expect(approvalFields("visibility_update", { changes: [{ field: "birthDate", visibility: "private" }] }, names)).toEqual([
    { key: "changes", label: "Changes", ordered: false, items: [item("Birth date: Private")] },
  ]);
  expect(approvalFields("meal_rule_create", { daysOfWeek: [] }, names)).toEqual([{ key: "daysOfWeek", label: "Days of week", text: "Every day" }]);
});
