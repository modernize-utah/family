import { z } from "zod";
import { defineWidget, flag, size } from "@/lib/dashboard/define";

export const todoWidget = defineWidget({
  type: "todo",
  name: "To-do",
  description: "Responsibilities and calendar events for the day or week.",
  category: "Family",
  size: { min: size(3, 4), default: size(4, 8), max: size(12, 16) },
  settings: z.object({
  range: z.enum(["day", "week"]).default("day"),
  showResponsibilities: flag(true),
  showCalendar: flag(true),
  onlyMine: flag(true),
  }),
});
