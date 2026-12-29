import { z } from "zod";
import { defineWidget, recordId, size } from "@/lib/dashboard/define";

export const turnWidget = defineWidget({
  type: "turn",
  name: "Turn",
  description: "Whose turn it is, with Next and Skip.",
  category: "Family",
  size: { min: size(3, 3), default: size(4, 4), max: size(8, 10) },
  settings: z.object({
  turnId: recordId(),
  }),
});
