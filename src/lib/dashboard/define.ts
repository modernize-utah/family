import { z } from "zod";

export const GRID_COLUMNS = 12;
export const MAX_WIDGET_ROWS = 16;

export type WidgetSize = { w: number; h: number };
export type WidgetCategory = "Family" | "Tools";

export type WidgetDefinition<T extends string = string, S extends z.ZodObject = z.ZodObject> = {
  /** Stable identifier stored in saved dashboards. Never rename it. */
  type: T;
  name: string;
  description: string;
  category: WidgetCategory;
  size: { min: WidgetSize; default: WidgetSize; max: WidgetSize };
  /** Every field needs a default so that `settings.parse({})` succeeds. */
  settings: S;
};

export function defineWidget<const T extends string, S extends z.ZodObject>(definition: WidgetDefinition<T, S>) {
  return definition;
}

export const size = (w: number, h: number): WidgetSize => ({ w, h });

/** Reference to a record chosen in settings. Null means nothing is chosen. */
export const recordId = () => z.string().min(1).max(200).nullable().default(null);
export const recordIds = (max: number) => z.array(z.string().min(1).max(200)).max(max).default([]);
export const flag = (value: boolean) => z.boolean().default(value);
