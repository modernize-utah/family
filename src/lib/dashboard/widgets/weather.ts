import { z } from "zod";
import { defineWidget, size } from "@/lib/dashboard/define";

export const weatherWidget = defineWidget({
  type: "weather",
  name: "Weather",
  description: "Current conditions and a short forecast.",
  category: "Tools",
  size: { min: size(3, 4), default: size(4, 4), max: size(8, 8) },
  settings: z.object({
  location: z
    .object({
      name: z.string().min(1).max(120),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    })
    .nullable()
    .default(null),
  unit: z.enum(["fahrenheit", "celsius"]).default("fahrenheit"),
  }),
});
