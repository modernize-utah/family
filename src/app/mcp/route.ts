import { createMcpHandler } from "@modelcontextprotocol/server";
import { authenticateMcp, getNotesService } from "@/server/composition";
import { createNotesServer } from "@/server/mcp/create-notes-server";

async function handle(request: Request) {
  const actor = await authenticateMcp(request);
  if (actor === "unavailable") {
    return Response.json({ error: "database is not configured" }, { status: 503 });
  }
  if (!actor) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const handler = createMcpHandler(() => createNotesServer(actor, getNotesService()));
  return handler.fetch(request, {
    authInfo: {
      token: "verified",
      clientId: actor.tenantId,
      scopes: ["notes:read", "notes:write"],
      extra: { tenantId: actor.tenantId, method: actor.method },
    },
  });
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
