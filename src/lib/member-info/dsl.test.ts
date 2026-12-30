import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import path from "node:path";
import { definitionJsonSchema, parseDefinition, stampNextVersion, toInfoKey, validateNextVersion, type InfoDefinition } from "./dsl";
import { GLOBAL_INFO_TYPES } from "./global-types";
import released from "./global-types/released.json";
import { formatInfoValue, normalizeFieldValue, normalizeValues, normalizeWebsite } from "./values";

const v1 = parseDefinition({
  dslVersion: 1,
  key: "race",
  version: 1,
  label: "Race",
  category: "activities",
  fields: [
    { key: "date", label: "Date", type: "date", required: true },
    { key: "bib", label: "Bib", type: "text", secure: true, required: true },
    { key: "kind", label: "Kind", type: "select", options: [{ value: "road", label: "Road" }, { value: "trail", label: "Trail" }] },
    { key: "old", label: "Old", type: "text" },
  ],
});
const v2 = stampNextVersion(v1, {
  ...v1,
  fields: [
    ...v1.fields.slice(0, 3),
    { ...v1.fields[3], deprecated: { inVersion: 1 } },
    { key: "time", label: "Finish time", type: "duration" },
  ],
});
const edit = (i: number, change: object): InfoDefinition => ({ ...v2, fields: v2.fields.map((f, n) => (n === i ? { ...f, ...change } : f)) });

describe("global types", () => {
  it("registers every JSON file", () => {
    const files = readdirSync(path.join(__dirname, "global-types")).filter((f) => f.endsWith(".json") && f !== "released.json");
    expect(files.map((f) => f.replace(".json", "")).sort()).toEqual([...GLOBAL_INFO_TYPES.keys()].sort());
  });

  it.each([...GLOBAL_INFO_TYPES])("%s is valid and append-only", (key, versions) => {
    versions.forEach((d, i) => {
      expect(d.key).toBe(key);
      expect(d.version).toBe(i + 1);
      if (i > 0) expect(validateNextVersion(versions[i - 1], d)).toEqual([]);
      const hash = createHash("sha256").update(JSON.stringify(d)).digest("hex");
      // A mismatch means a released version changed. Add a new version and record its hash.
      expect({ id: `${key}@${d.version}`, hash: (released as Record<string, string>)[`${key}@${d.version}`] }).toEqual({ id: `${key}@${d.version}`, hash });
      for (const f of d.fields) {
        for (const target of f.entryTypes ?? []) expect(GLOBAL_INFO_TYPES.has(target)).toBe(true);
        if (f.default !== undefined) expect(() => normalizeFieldValue(f, f.default)).not.toThrow();
      }
    });
  });
});

describe("definition format", () => {
  it("exports JSON Schema", () => {
    expect(JSON.stringify(definitionJsonSchema())).toContain("multi_select");
  });
  it("rejects invalid definitions", () => {
    expect(() => parseDefinition({ ...v1, extra: 1 })).toThrow();
    expect(() => parseDefinition({ ...v1, defaultVisibility: "public" })).toThrow(/public/);
    expect(() => parseDefinition({ ...v1, fields: [v1.fields[0], v1.fields[0]] })).toThrow(/twice/);
    expect(() => parseDefinition({ ...v1, fields: [{ key: "a", label: "A", type: "select" }] })).toThrow(/choice/);
    expect(() => parseDefinition({ ...v1, key: "constructor" })).toThrow();
    expect(toInfoKey("5K Race!")).toBe("field_5k_race");
  });
  it("enforces versioning rules", () => {
    expect(validateNextVersion(v1, v2)).toEqual([]);
    expect(v2.fields[3].deprecated?.inVersion).toBe(2);
    expect(validateNextVersion(v1, { ...v2, fields: v2.fields.slice(1) })[0]).toMatch(/removed/);
    expect(validateNextVersion(v1, edit(0, { type: "text" }))[0]).toMatch(/datatype/);
    expect(validateNextVersion(v1, edit(1, { secure: false }))[0]).toMatch(/secure/);
    expect(validateNextVersion(v1, edit(2, { options: [{ value: "road", label: "Road" }] }))[0]).toMatch(/choice/);
    expect(validateNextVersion(v1, { ...v2, version: 3 }).length).toBeGreaterThan(0);
    const v3 = { ...v2, version: 3, fields: v2.fields.map((f) => ({ ...f, deprecated: undefined })) };
    expect(validateNextVersion(v2, v3)[0]).toMatch(/restored/);
  });
});

describe("values", () => {
  it("splits secure values and enforces required fields", () => {
    expect(normalizeValues(v1, { date: "2026-05-01", bib: "42", kind: "Trail" })).toEqual({
      values: { date: "2026-05-01", kind: "trail" },
      secureValues: { bib: "42" },
      missingSecure: [],
    });
    expect(() => normalizeValues(v1, { date: "2026-05-01" })).toThrow(/Bib is required/);
    expect(normalizeValues(v1, { date: "2026-05-01" }, { deferSecure: true }).missingSecure).toEqual(["bib"]);
    expect(() => normalizeValues(v1, { nope: 1 })).toThrow(/Unknown/);
  });
  it("carries active values into a new version", () => {
    const next = normalizeValues(v2, { time: "25:30" }, { previous: { date: "2026-05-01", bib: "42", old: "x" } });
    expect(next.values).toEqual({ date: "2026-05-01", time: 1530 });
    expect(formatInfoValue(v2.fields[4], 1530)).toBe("25:30");
  });
  it("validates datatypes", () => {
    const f = (type: InfoDefinition["fields"][number]["type"]) => ({ key: "a", label: "A", type });
    expect(() => normalizeFieldValue(f("date"), "2026-02-30")).toThrow();
    expect(normalizeFieldValue(f("currency"), "$1,200.456")).toBe(1200.46);
    expect(normalizeFieldValue(f("boolean"), false)).toBe(false);
    expect(() => normalizeFieldValue(f("contact"), { fax: "1" })).toThrow();
    expect(() => normalizeWebsite("javascript:alert(1)")).toThrow();
    expect(() => normalizeWebsite("ftp://example.com")).toThrow();
    expect(normalizeWebsite("example.com")).toBe("https://example.com/");
  });
});
