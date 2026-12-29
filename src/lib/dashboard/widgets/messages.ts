import { z } from "zod";
import { defineWidget, flag, size } from "@/lib/dashboard/define";

export const messagesWidget = defineWidget({
  type: "messages",
  name: "Messages",
  description: "Recent conversations and unread counts.",
  category: "Family",
  size: { min: size(3, 3), default: size(4, 5), max: size(12, 12) },
  settings: z.object({
  unreadOnly: flag(false),
  limit: z.number().int().min(1).max(20).default(5),
  }),
});
