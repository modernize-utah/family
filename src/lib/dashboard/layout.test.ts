import { GRID_COLUMNS, MAX_WIDGET_ROWS } from "@/lib/dashboard/define";
import { addWidget, createWidget, MAX_WIDGETS, moveWidget, overlaps, parseDashboardInput, readingOrder, repairDashboard, resizeWidget, starterDashboard, type DashboardWidget } from "@/lib/dashboard/layout";
import { WIDGETS } from "@/lib/dashboard/registry";

function expectValid(widgets: DashboardWidget[]) {
  widgets.forEach((a, i) => widgets.slice(i + 1).forEach((b) => expect(overlaps(a, b)).toBe(false)));
  expect(() => parseDashboardInput({ widgets })).not.toThrow();
}

describe("widget registry", () => {
  it("has unique types", () => {
    expect(new Set(WIDGETS.map((widget) => widget.type)).size).toBe(WIDGETS.length);
  });

  it.each(WIDGETS.map((widget) => [widget.type, widget] as const))("%s has consistent sizes and defaults", (_, widget) => {
    const { min, default: initial, max } = widget.size;
    for (const side of ["w", "h"] as const) {
      expect(min[side]).toBeGreaterThanOrEqual(1);
      expect(min[side]).toBeLessThanOrEqual(initial[side]);
      expect(initial[side]).toBeLessThanOrEqual(max[side]);
    }
    expect(max.w).toBeLessThanOrEqual(GRID_COLUMNS);
    expect(max.h).toBeLessThanOrEqual(MAX_WIDGET_ROWS);
    expect(widget.settings.safeParse({}).success).toBe(true);
  });
});

describe("dashboard layout", () => {
  const clock = createWidget("clock", "a");

  it("accepts the starter layout", () => expectValid(starterDashboard()));

  it("rejects invalid input", () => {
    for (const widgets of [
      [{ ...clock, type: "nope" }],
      [{ ...clock, w: 1 }],
      [{ ...clock, x: 11 }],
      [{ ...clock, settings: { timeZone: "Mars/Base" } }],
      [clock, clock],
      Array.from({ length: MAX_WIDGETS + 1 }, (_, i) => createWidget("clock", `c${i}`)),
    ]) {
      expect(() => parseDashboardInput({ widgets })).toThrow();
    }
  });

  it("repairs stored layouts", () => {
    const [repaired, ...rest] = repairDashboard([
      { ...clock, x: 11, w: 12, settings: { style: "sundial", showSeconds: true, gone: 1 } },
      { ...clock, id: "b", type: "retired" },
      "junk",
    ]);
    expect(rest).toEqual([]);
    expect(repaired).toMatchObject({ x: 4, w: 8, settings: { style: "digital", showSeconds: true } });
    expect(repaired.settings).not.toHaveProperty("gone");
    expect(repairDashboard(null)).toEqual([]);
  });

  it("adds, resizes, and moves without overlap", () => {
    let widgets = starterDashboard();
    for (const widget of WIDGETS) widgets = addWidget(widgets, widget.type, `n-${widget.type}`);
    expectValid(widgets);
    widgets = resizeWidget(widgets, "starter-messages", { w: 12, h: 8 });
    expectValid(widgets);
    const before = readingOrder(widgets).map((widget) => widget.id);
    const moved = moveWidget(widgets, before[1], 1);
    expectValid(moved);
    const after = readingOrder(moved).map((widget) => widget.id);
    expect(after.slice(1, 3)).toEqual([before[2], before[1]]);
    for (const widget of moved) {
      const original = widgets.find((item) => item.id === widget.id)!;
      expect([widget.w, widget.h]).toEqual([original.w, original.h]);
    }
  });
});
