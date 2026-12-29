import { withAgentSession } from "@/server/ai/route";
import { uploadAgentAttachment } from "@/server/ai/service";

export const maxDuration = 60;

export function POST(request: Request) {
  return withAgentSession(request, (actor) => uploadAgentAttachment(actor, request));
}
