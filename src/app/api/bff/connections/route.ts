import { jsonError, readBody, withAgentSession } from "@/server/ai/route";
import { isProxying, type Actor } from "@/server/auth/actor";
import { getOAuthServer } from "@/server/composition";

const owner = (actor: Actor) => (isProxying(actor) && !actor.actingUserId ? null : actor.userId);

export function GET(request: Request) {
  return withAgentSession(request, async (actor) => {
    const server = getOAuthServer();
    const userId = owner(actor);
    if (!server || !userId) {
      return jsonError("forbidden", 403);
    }
    return { mcpUrl: server.resource, connections: await server.connections(userId) };
  });
}

export function DELETE(request: Request) {
  return withAgentSession(request, async (actor) => {
    const server = getOAuthServer();
    const userId = owner(actor);
    const body = (await readBody(request)) as { id?: unknown } | null;
    if (!server || !userId) {
      return jsonError("forbidden", 403);
    }
    if (typeof body?.id !== "string" || !(await server.disconnect(userId, body.id))) {
      return jsonError("Connection not found", 404);
    }
    return new Response(null, { status: 204 });
  });
}
