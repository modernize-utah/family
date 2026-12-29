import { z } from "zod";
import { RESPONSIBILITY_PRIORITIES } from "@/server/turns/constants";
import { defineWidget, flag, size } from "@/lib/dashboard/define";

export const responsibilitiesWidget = defineWidget({
  type: "responsibilities",
  name: "Responsibilities",
  description: "Responsibilities and their status.",
  category: "Family",
  size: { min: size(3, 3), default: size(4, 6), max: size(12, 16) },
  settings: z.object({
  onlyMine: flag(true),
  hideCompleted: flag(false),
  priority: z.enum(RESPONSIBILITY_PRIORITIES).nullable().default(null),
  }),
});
