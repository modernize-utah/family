import { compareBirthDatesOldestFirst, composeBirthDate, formatBirthDate, normalizeBirthDateValue, parseBirthDateParts } from "./birth-date";

describe("birth dates", () => {
  it("accepts year, year and month, full dates, and month and day", () => {
    expect(normalizeBirthDateValue("1970")).toBe("1970");
    expect(normalizeBirthDateValue("1970-05")).toBe("1970-05");
    expect(normalizeBirthDateValue("1970-05-12")).toBe("1970-05-12");
    expect(normalizeBirthDateValue("--05-12")).toBe("--05-12");
    expect(composeBirthDate({ year: "1970", month: "5", day: "" })).toBe("1970-05");
    expect(parseBirthDateParts("1970-05")).toEqual({ year: "1970", month: "05", day: "" });
  });

  it("formats partial dates for display", () => {
    expect(formatBirthDate("1970")).toBe("1970");
    expect(formatBirthDate("1970-05")).toBe("May 1970");
    expect(formatBirthDate("1970-05-12")).toBe("May 12, 1970");
  });

  it("orders older birth dates first", () => {
    expect(compareBirthDatesOldestFirst("1960", "1970-05")).toBeLessThan(0);
    expect(compareBirthDatesOldestFirst("1970-05-12", "1970-05")).toBeGreaterThan(0);
    expect(compareBirthDatesOldestFirst(null, "1970")).toBeGreaterThan(0);
  });
});
