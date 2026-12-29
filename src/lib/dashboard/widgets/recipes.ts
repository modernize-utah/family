import { z } from "zod";
import { defineWidget, recordIds, size } from "@/lib/dashboard/define";

export const recipesWidget = defineWidget({
  type: "recipes",
  name: "Recipes",
  description: "A recipe of the day, recent recipes, or ones you pick.",
  category: "Family",
  size: { min: size(3, 3), default: size(4, 5), max: size(12, 12) },
  settings: z.object({
  mode: z.enum(["daily", "recent", "picked"]).default("daily"),
  recipeIds: recordIds(20),
  }),
});
