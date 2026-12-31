import { normalizeMilestone } from "@/lib/milestones";

const base = {
  name: "High school graduation",
  type: "graduation",
  detail: "High school",
  description: "Graduated with honors",
  location: "Salt Lake City",
  date: "2024-05-30",
};

it("requires the shared fields and a type-specific detail", () => {
  expect(normalizeMilestone(base)).toMatchObject({ type: "graduation", detail: "High school", visibility: "immediate" });
  expect(() => normalizeMilestone({ ...base, detail: "" })).toThrow("Level is required");
  expect(() => normalizeMilestone({ ...base, type: "ordination", detail: "" })).toThrow("Office is required");
  expect(() => normalizeMilestone({ ...base, type: "event", detail: "" })).toThrow("Category is required");
  expect(() => normalizeMilestone({ ...base, type: "other", detail: "" })).toThrow("Label is required");
  expect(() => normalizeMilestone({ ...base, description: "" })).toThrow("Description is required");
  expect(() => normalizeMilestone({ ...base, location: "" })).toThrow("Location is required");
  expect(() => normalizeMilestone({ ...base, date: "May 30" })).toThrow("YYYY-MM-DD");
});

it("clears detail for types that do not use it", () => {
  expect(normalizeMilestone({ ...base, type: "baptism", detail: "ignored" }).detail).toBe("");
});
