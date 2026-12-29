import { z } from "zod";
import { defineWidget, flag, recordId, size } from "@/lib/dashboard/define";

export const listWidget = defineWidget({
  type: "list",
  name: "List",
  description: "One list you can check off.",
  category: "Family",
  size: { min: size(3, 3), default: size(4, 6), max: size(12, 16) },
  settings: z.object({
  listId: recordId(),
  showCompleted: flag(false),
  }),
});
