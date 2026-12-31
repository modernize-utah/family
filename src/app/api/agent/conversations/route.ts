import { resolveAgentAccess } from "@/server/ai/access";
import { jsonError, withAgentUser } from "@/server/ai/route";
import { listAgentConversations } from "@/server/db/ai-records";

export function GET(request: Request) {
  return withAgentUser(request, async (actor) => {
    const access = await resolveAgentAccess(actor);
    return access?.chatEnabled
      ? { conversations: await listAgentConversations(access.scope) }
      : jsonError("forbidden", 403);
  });
}
