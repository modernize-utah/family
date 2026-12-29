import { z } from "zod";
import { defineWidget, flag, size } from "@/lib/dashboard/define";

export const mealsWidget = defineWidget({
  type: "meals",
  name: "Meals",
  description: "Planned meals for today or this week.",
  category: "Family",
  size: { min: size(3, 3), default: size(4, 5), max: size(12, 12) },
  settings: z.object({
  range: z.enum(["day", "week"]).default("week"),
  showPrep: flag(true),
  }),
});
