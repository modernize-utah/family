import { withAgentSession } from "@/server/ai/route";
import { agentStatus } from "@/server/ai/service";

export function GET(request: Request) {
  return withAgentSession(request, agentStatus);
}
