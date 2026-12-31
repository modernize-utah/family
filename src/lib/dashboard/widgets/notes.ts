import { z } from "zod";
import { defineWidget, size } from "@/lib/dashboard/define";

export const notesWidget = defineWidget({
  type: "notes",
  name: "Notes",
  description: "Your latest note, with arrows to earlier notes.",
  category: "Tools",
  size: { min: size(3, 4), default: size(4, 5), max: size(12, 12) },
  settings: z.object({}),
});
