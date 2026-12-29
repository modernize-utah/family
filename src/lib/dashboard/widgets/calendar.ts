import { z } from "zod";
import { defineWidget, recordIds, size } from "@/lib/dashboard/define";

export const calendarWidget = defineWidget({
  type: "calendar",
  name: "Calendar",
  description: "One day of events on an hourly timeline.",
  category: "Family",
  size: { min: size(3, 5), default: size(5, 8), max: size(12, 16) },
  settings: z.object({
  /** Empty shows every calendar. */
  sourceIds: recordIds(50),
  /** Null scrolls to the current time or the first event. */
  startHour: z.number().int().min(0).max(23).nullable().default(null),
  }),
});
