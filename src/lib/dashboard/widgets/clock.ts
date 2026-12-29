import { z } from "zod";
import { isIanaTimeZone } from "@/lib/assignment-schedule";
import { defineWidget, flag, size } from "@/lib/dashboard/define";

export const clockWidget = defineWidget({
  type: "clock",
  name: "Clock",
  description: "A digital or analog clock.",
  category: "Tools",
  size: { min: size(2, 2), default: size(3, 3), max: size(8, 8) },
  settings: z.object({
  style: z.enum(["digital", "analog"]).default("digital"),
  hour24: flag(false),
  showSeconds: flag(false),
  showDate: flag(true),
  /** Null uses the device's time zone. */
  timeZone: z.string().max(64).refine(isIanaTimeZone).nullable().default(null),
  }),
});
