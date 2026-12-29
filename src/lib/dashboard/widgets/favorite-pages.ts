import { z } from "zod";
import { APP_PAGE_IDS } from "@/lib/app-pages";
import { defineWidget, size } from "@/lib/dashboard/define";

export const favoritePagesWidget = defineWidget({
  type: "favorite-pages",
  name: "Favorite pages",
  description: "Shortcuts to pages in the app.",
  category: "Tools",
  size: { min: size(2, 2), default: size(4, 4), max: size(12, 10) },
  settings: z.object({
  pages: z.array(z.enum(APP_PAGE_IDS)).max(APP_PAGE_IDS.length).default(["messages", "calendar", "meals", "lists"]),
  layout: z.enum(["grid", "list"]).default("grid"),
  }),
});
