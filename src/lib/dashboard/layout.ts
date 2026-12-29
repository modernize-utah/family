import { z } from "zod";
import { GRID_COLUMNS, MAX_WIDGET_ROWS, type WidgetDefinition, type WidgetSize } from "@/lib/dashboard/define";
import { findWidget, getWidget, isWidgetType, type WidgetType } from "@/lib/dashboard/registry";

export const DASHBOARD_VERSION = 1;
export const MAX_WIDGETS = 40;
export const MAX_DASHBOARD_BYTES = 64 * 1024;
export const MAX_TITLE_LENGTH = 60;
const MAX_ROW = MAX_WIDGETS * MAX_WIDGET_ROWS;

export type Box = { x: number; y: number; w: number; h: number };

export type DashboardWidget = Box & {
  id: string;
  type: WidgetType;
  /** Empty uses the widget's default title. */
  title: string;
  settings: Record<string, unknown>;
};

export type Dashboard = {
  version: number;
  widgets: DashboardWidget[];
  /** False while the member is seeing the starter layout. */
  saved: boolean;
};

export class DashboardInputError extends Error {}

const widgetSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  type: z.string().max(64),
  title: z.string().trim().max(MAX_TITLE_LENGTH).default(""),
  x: z.number().int().min(0).max(GRID_COLUMNS - 1),
  y: z.number().int().min(0).max(MAX_ROW),
  w: z.number().int().min(1).max(GRID_COLUMNS),
  h: z.number().int().min(1).max(MAX_WIDGET_ROWS),
  settings: z.record(z.string(), z.unknown()).default({}),
});

const inputSchema = z.object({ widgets: z.array(widgetSchema).max(MAX_WIDGETS) });

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function clampSize(definition: WidgetDefinition, { w, h }: WidgetSize): WidgetSize {
  const { min, max } = definition.size;
  return { w: clamp(Math.round(w), min.w, max.w), h: clamp(Math.round(h), min.h, max.h) };
}

export function overlaps(a: Box, b: Box) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function readingOrder<T extends Box>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.y - b.y || a.x - b.x);
}

/** Moves every item as far up as it can go without overlapping another. */
export function compact<T extends Box>(items: readonly T[]): T[] {
  const placed: T[] = [];
  for (const item of readingOrder(items)) {
    let y = 0;
    for (let hit = placed.find((other) => overlaps(other, { ...item, y })); hit; ) {
      y = hit.y + hit.h;
      hit = placed.find((other) => overlaps(other, { ...item, y }));
    }
    placed.push({ ...item, y });
  }
  return placed;
}

/** Strictly validates a layout a member is saving. */
export function parseDashboardInput(input: unknown): DashboardWidget[] {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    throw new DashboardInputError(`A dashboard can hold up to ${MAX_WIDGETS} widgets with valid positions`);
  }
  const ids = new Set<string>();
  const widgets = parsed.data.widgets.map((widget): DashboardWidget => {
    if (ids.has(widget.id)) {
      throw new DashboardInputError("Each widget needs its own id");
    }
    ids.add(widget.id);
    if (!isWidgetType(widget.type)) {
      throw new DashboardInputError("Unknown widget type");
    }
    const definition = getWidget(widget.type);
    const fitted = clampSize(definition, widget);
    if (fitted.w !== widget.w || fitted.h !== widget.h || widget.x + widget.w > GRID_COLUMNS) {
      throw new DashboardInputError(`${definition.name} cannot be that size`);
    }
    const settings = definition.settings.safeParse(widget.settings);
    if (!settings.success) {
      throw new DashboardInputError(`${definition.name} has invalid settings`);
    }
    return { ...widget, type: widget.type, settings: settings.data };
  });
  return compact(widgets);
}

function repairSettings(definition: WidgetDefinition, stored: unknown): Record<string, unknown> {
  const source = stored && typeof stored === "object" ? (stored as Record<string, unknown>) : {};
  const kept: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(definition.settings.shape)) {
    if (Object.hasOwn(source, key) && (field as z.ZodType).safeParse(source[key]).success) {
      kept[key] = source[key];
    }
  }
  return definition.settings.parse(kept);
}

/** Loads a stored layout, dropping retired widgets and resetting settings that no longer fit. */
export function repairDashboard(stored: unknown): DashboardWidget[] {
  if (!Array.isArray(stored)) {
    return [];
  }
  const ids = new Set<string>();
  const widgets: DashboardWidget[] = [];
  for (const raw of stored.slice(0, MAX_WIDGETS)) {
    const parsed = widgetSchema.safeParse(raw);
    if (!parsed.success || ids.has(parsed.data.id)) {
      continue;
    }
    const definition = findWidget(parsed.data.type);
    if (!definition) {
      continue;
    }
    ids.add(parsed.data.id);
    const fitted = clampSize(definition, parsed.data);
    widgets.push({
      ...parsed.data,
      ...fitted,
      type: definition.type as WidgetType,
      x: Math.min(parsed.data.x, GRID_COLUMNS - fitted.w),
      settings: repairSettings(definition, parsed.data.settings),
    });
  }
  return compact(widgets);
}

export function createWidget(type: WidgetType, id: string, x = 0, y = 0): DashboardWidget {
  const definition = getWidget(type);
  return { id, type, title: "", x, y, ...definition.size.default, settings: definition.settings.parse({}) };
}

export function starterDashboard(): DashboardWidget[] {
  return [
    { ...createWidget("calendar", "starter-calendar", 0, 0), w: 4, h: 10 },
    { ...createWidget("todo", "starter-todo", 4, 0), w: 4, h: 6 },
    { ...createWidget("messages", "starter-messages", 4, 6), w: 4, h: 4 },
    { ...createWidget("responsibilities", "starter-responsibilities", 8, 0), w: 4, h: 5 },
    { ...createWidget("meals", "starter-meals", 8, 5), w: 4, h: 5 },
  ];
}

/** Adds a widget in the first open spot. */
export function addWidget(widgets: DashboardWidget[], type: WidgetType, id: string): DashboardWidget[] {
  const widget = createWidget(type, id);
  const bottom = Math.max(0, ...widgets.map((other) => other.y + other.h));
  for (let y = 0; y <= bottom; y += 1) {
    for (let x = 0; x + widget.w <= GRID_COLUMNS; x += 1) {
      const candidate = { ...widget, x, y };
      if (!widgets.some((other) => overlaps(other, candidate))) {
        return compact([...widgets, candidate]);
      }
    }
  }
  return widgets;
}

/** Resizes one widget and pushes anything it now covers below it. */
export function resizeWidget(widgets: DashboardWidget[], id: string, next: WidgetSize): DashboardWidget[] {
  const target = widgets.find((widget) => widget.id === id);
  if (!target) {
    return widgets;
  }
  const fitted = clampSize(getWidget(target.type), next);
  const resized = { ...target, ...fitted, x: Math.min(target.x, GRID_COLUMNS - fitted.w) };
  const placed: DashboardWidget[] = [resized];
  for (const other of readingOrder(widgets)) {
    if (other.id === id) {
      continue;
    }
    const moved = { ...other };
    for (let hit = placed.find((item) => overlaps(item, moved)); hit; ) {
      moved.y = hit.y + hit.h;
      hit = placed.find((item) => overlaps(item, moved));
    }
    placed.push(moved);
  }
  return compact(placed);
}

/** Swaps a widget with its neighbor in reading order, keeping every widget's size. */
export function moveWidget(widgets: DashboardWidget[], id: string, direction: -1 | 1): DashboardWidget[] {
  const order = readingOrder(widgets);
  const from = order.findIndex((widget) => widget.id === id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= order.length) {
    return widgets;
  }
  const slots = order.map(({ x, y }) => ({ x, y }));
  [order[from], order[to]] = [order[to], order[from]];
  const swapped = compact(
    order.map((widget, index) => ({ ...widget, ...slots[index], x: Math.min(slots[index].x, GRID_COLUMNS - widget.w) })),
  );
  if (swapped.every((widget, index) => widget.id === order[index].id)) {
    return swapped;
  }
  // Differently sized widgets can reshuffle, so lay them out again in the requested order.
  let x = 0;
  let y = 0;
  let rowHeight = 0;
  return order.map((widget) => {
    if (x + widget.w > GRID_COLUMNS) {
      x = 0;
      y += rowHeight;
      rowHeight = 0;
    }
    const placed = { ...widget, x, y };
    x += widget.w;
    rowHeight = Math.max(rowHeight, widget.h);
    return placed;
  });
}
