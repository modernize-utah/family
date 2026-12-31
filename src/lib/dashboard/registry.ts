import type { z } from "zod";
import type { WidgetDefinition } from "@/lib/dashboard/define";
import { calendarWidget } from "@/lib/dashboard/widgets/calendar";
import { todoWidget } from "@/lib/dashboard/widgets/todo";
import { turnWidget } from "@/lib/dashboard/widgets/turn";
import { responsibilitiesWidget } from "@/lib/dashboard/widgets/responsibilities";
import { messagesWidget } from "@/lib/dashboard/widgets/messages";
import { schoolWidget } from "@/lib/dashboard/widgets/school";
import { listWidget } from "@/lib/dashboard/widgets/list";
import { mealsWidget } from "@/lib/dashboard/widgets/meals";
import { recipesWidget } from "@/lib/dashboard/widgets/recipes";
import { notesWidget } from "@/lib/dashboard/widgets/notes";
import { weatherWidget } from "@/lib/dashboard/widgets/weather";
import { clockWidget } from "@/lib/dashboard/widgets/clock";
import { calculatorWidget } from "@/lib/dashboard/widgets/calculator";
import { favoritePagesWidget } from "@/lib/dashboard/widgets/favorite-pages";

/** Every widget members can add, in catalog order. */
export const WIDGETS = [
  calendarWidget,
  todoWidget,
  turnWidget,
  responsibilitiesWidget,
  messagesWidget,
  schoolWidget,
  listWidget,
  mealsWidget,
  recipesWidget,
  notesWidget,
  weatherWidget,
  clockWidget,
  calculatorWidget,
  favoritePagesWidget,
] as const;

type Registered = (typeof WIDGETS)[number];
export type WidgetType = Registered["type"];
export type WidgetSettings<T extends WidgetType> = z.output<Extract<Registered, { type: T }>["settings"]>;

const byType = new Map<string, WidgetDefinition>(WIDGETS.map((widget) => [widget.type, widget as WidgetDefinition]));

export function findWidget(type: string): WidgetDefinition | undefined {
  return byType.get(type);
}

export function isWidgetType(type: string): type is WidgetType {
  return byType.has(type);
}

export function getWidget(type: WidgetType): WidgetDefinition {
  return byType.get(type)!;
}
