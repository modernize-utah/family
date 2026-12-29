import { createMcpHandler } from "@modelcontextprotocol/server";
import { authenticateMcp, getFavoritesService, getFieldsService, getNotesService } from "@/server/composition";
import { createFamilyMcpServer } from "@/server/mcp/create-family-server";

async function handle(request: Request) {
  const actor = await authenticateMcp(request);
  if (actor === "unavailable") {
    return Response.json({ error: "database is not configured" }, { status: 503 });
  }
  if (!actor) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const handler = createMcpHandler(() => createFamilyMcpServer(actor, getNotesService(), getFieldsService(), getFavoritesService()));
  return handler.fetch(request, {
    authInfo: {
      token: "verified",
      clientId: actor.tenantId,
      scopes: actor.userId ? ["notes:read", "notes:write", "profile:read", "favorites:read", "favorites:write"] : ["notes:read", "notes:write"],
      extra: { tenantId: actor.tenantId, method: actor.method },
    },
  });
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
