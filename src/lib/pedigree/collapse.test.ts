import { toggleId } from "@/lib/pedigree/collapse";

describe("tree collapse", () => {
  it("toggles a branch id on and off", () => {
    expect(toggleId([], "jason")).toEqual(["jason"]);
    expect(toggleId(["jason", "naomi"], "jason")).toEqual(["naomi"]);
  });
});
