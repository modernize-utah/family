import { z } from "zod";
import { defineWidget, flag, recordId, size } from "@/lib/dashboard/define";

export const schoolWidget = defineWidget({
  type: "school",
  name: "School",
  description: "Missing, due, and upcoming school work.",
  category: "Family",
  size: { min: size(3, 3), default: size(4, 6), max: size(12, 16) },
  settings: z.object({
  /** Null shows everyone. */
  personId: recordId(),
  showMissing: flag(true),
  showToday: flag(true),
  showUpcoming: flag(true),
  }),
});
