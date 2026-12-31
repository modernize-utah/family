import { readBody, withAgentUser } from "@/server/ai/route";
import { agentChat } from "@/server/ai/service";

export const maxDuration = 300;

export function POST(request: Request) {
  return withAgentUser(request, async (actor) => agentChat(actor, await readBody(request)));
}
