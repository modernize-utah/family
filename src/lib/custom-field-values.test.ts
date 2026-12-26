import {
  fieldValueError,
  formatFieldValue,
  normalizeFieldValue,
  parseListValue,
  parseRangeValue,
  serializeListValue,
  serializeRangeValue,
} from "./custom-field-values";

describe("custom field values", () => {
  it("keeps short and long text", () => {
    expect(normalizeFieldValue("  Arrival  ", "short")).toBe("Arrival");
    expect(normalizeFieldValue("A longer note", "long")).toBe("A longer note");
  });

  it("accepts real dates and rejects impossible ones", () => {
    expect(normalizeFieldValue("2026-12-26", "date")).toBe("2026-12-26");
    expect(fieldValueError("2026-02-31", "date")).toBe("Date must be a real calendar date");
  });

  it("accepts numbers and rejects other text", () => {
    expect(normalizeFieldValue("42.5", "number")).toBe("42.5");
    expect(fieldValueError("forty", "number")).toBe("Value must be a number");
  });

  it("requires the first range number to be lower than the second", () => {
    expect(normalizeFieldValue(serializeRangeValue("1", "5"), "range")).toBe('{"min":1,"max":5}');
    expect(parseRangeValue('{"min":1,"max":5}')).toEqual({ min: 1, max: 5 });
    expect(fieldValueError('{"min":5,"max":1}', "range")).toBe("Range start must be lower than range end");
    expect(fieldValueError('{"min":3,"max":3}', "range")).toBe("Range start must be lower than range end");
  });

  it("stores ordered and unordered lists as JSON arrays", () => {
    expect(normalizeFieldValue(serializeListValue(["Gold", "Silver"]), "ordered")).toBe('["Gold","Silver"]');
    expect(parseListValue('["Tea","Coffee"]')).toEqual(["Tea", "Coffee"]);
    expect(formatFieldValue('["Gold","Silver"]', "ordered")).toBe("1. Gold\n2. Silver");
    expect(formatFieldValue('["Tea","Coffee"]', "unordered")).toBe("Tea, Coffee");
  });

  it("formats dates and ranges for display", () => {
    expect(formatFieldValue("2026-12-26", "date")).toBe(new Date(2026, 11, 26).toLocaleDateString());
    expect(formatFieldValue('{"min":2,"max":8}', "range")).toBe("2 – 8");
  });
});
