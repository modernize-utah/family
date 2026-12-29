import {
  displayFraction,
  formatExactAmount,
  formatIngredient,
  formatMeasure,
  fraction,
  parseAmount,
  scaleFraction,
} from "@/lib/recipe-amounts";

describe("parseAmount", () => {
  it.each(["1 1/2", "1-1/2", "1½", "1 ½", "1.5", "3/2", "1 and 1/2"])("reads %s", (text) => {
    expect(parseAmount(text)).toEqual({ amount: fraction(3, 2), maxAmount: null });
  });

  it("reads decimals, whole numbers, and ranges", () => {
    expect(parseAmount(".25")?.amount).toEqual(fraction(1, 4));
    expect(parseAmount("1,000")?.amount).toEqual(fraction(1000));
    expect(parseAmount("2-3")).toEqual({ amount: fraction(2), maxAmount: fraction(3) });
    expect(parseAmount("1/2–3/4")).toEqual({ amount: fraction(1, 2), maxAmount: fraction(3, 4) });
    expect(parseAmount("1-1/2 to 2")).toEqual({ amount: fraction(3, 2), maxAmount: fraction(2) });
  });

  it.each(["", "abc", "0", "1/0", "3-2", "-1", "999999"])("rejects %p", (text) => {
    expect(parseAmount(text)).toBeNull();
  });

  it("round-trips the exact edit text", () => {
    const amount = { amount: fraction(1), maxAmount: fraction(5, 2) };
    expect(parseAmount(formatExactAmount(amount.amount, amount.maxAmount))).toEqual(amount);
  });
});

describe("scaling", () => {
  const flour = { name: "flour", amount: fraction(3, 2), maxAmount: null, unit: "cups", note: "" };

  it("scales 1 1/2 cups for 4 to 2 1/4 cups for 6", () => {
    expect(scaleFraction(flour.amount, 4, 6)).toEqual(fraction(9, 4));
    expect(formatIngredient(flour, 4, 6)).toBe("2 1/4 cups flour");
  });

  it("keeps the unit and adjusts only plurals", () => {
    expect(formatMeasure({ ...flour, amount: fraction(2) }, 4, 2)).toEqual({ amount: "1", unit: "cup" });
    expect(formatMeasure({ ...flour, amount: fraction(1), unit: "teaspoon" }, 1, 6)).toEqual({
      amount: "6",
      unit: "teaspoons",
    });
    expect(formatMeasure({ ...flour, unit: "tbsp" }, 4, 8).unit).toBe("tbsp");
  });

  it("rounds uncommon fractions and marks them", () => {
    expect(displayFraction(fraction(2, 3)).text).toBe("2/3");
    expect(displayFraction(fraction(3, 5)).text).toBe("≈5/8");
    expect(displayFraction(fraction(99, 100)).text).toBe("≈1");
  });

  it("never shows zero for tiny amounts", () => {
    expect(displayFraction(fraction(1, 16)).text).toBe("1/16");
    expect(displayFraction(fraction(3, 100)).text).toBe("≈1/33");
  });

  it("shows the saved amount exactly at base servings", () => {
    expect(formatMeasure({ ...flour, amount: fraction(1, 5) }, 4, 4).amount).toBe("1/5");
  });

  it("scales ranges and leaves unmeasured ingredients alone", () => {
    expect(formatMeasure({ amount: fraction(2), maxAmount: fraction(3), unit: "cloves" }, 4, 6).amount).toBe(
      "3–4 1/2",
    );
    expect(formatIngredient({ name: "salt", amount: null, maxAmount: null, unit: "", note: "to taste" }, 4, 8)).toBe(
      "salt, to taste",
    );
  });
});
