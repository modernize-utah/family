import { resolveAgentAccess } from "@/server/ai/access";
import { jsonError, withAgentSession } from "@/server/ai/route";
import { deleteAgentConversation, findAgentConversation } from "@/server/db/ai-records";

type Context = { params: Promise<{ id: string }> };

export function GET(request: Request, { params }: Context) {
  return withAgentSession(request, async (actor) => {
    const access = await resolveAgentAccess(actor);
    if (!access?.chatEnabled) {
      return jsonError("forbidden", 403);
    }
    const conversation = await findAgentConversation(access.scope, (await params).id);
    return conversation ? { conversation } : jsonError("Chat not found", 404);
  });
}

export function DELETE(request: Request, { params }: Context) {
  return withAgentSession(request, async (actor) => {
    const access = await resolveAgentAccess(actor);
    if (!access?.chatEnabled) {
      return jsonError("forbidden", 403);
    }
    return (await deleteAgentConversation(access.scope, (await params).id))
      ? new Response(null, { status: 204 })
      : jsonError("Chat not found", 404);
  });
}
