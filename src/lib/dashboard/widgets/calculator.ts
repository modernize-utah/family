import { z } from "zod";
import { defineWidget, size } from "@/lib/dashboard/define";

export const calculatorWidget = defineWidget({
  type: "calculator",
  name: "Calculator",
  description: "Basic arithmetic.",
  category: "Tools",
  size: { min: size(3, 5), default: size(3, 6), max: size(6, 10) },
  settings: z.object({}),
});
