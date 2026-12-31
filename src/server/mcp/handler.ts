import { createMcpHandler } from "@modelcontextprotocol/server";
import { resolveAgentAccess } from "@/server/ai/access";
import { agentRules } from "@/server/ai/rules";
import { createApiForActor } from "@/server/api/app";
import { runWithActingContext } from "@/server/auth/acting-context";
import type { Actor } from "@/server/auth/actor";
import { authenticateMcp, getFavoritesService, getFieldsService, getInterestsService, getMemberInfoService, getMilestonesService, getOAuthServer, getRecipesService } from "@/server/composition";
import { createRegistryServer } from "@/server/mcp/registry-server";
import { OAUTH_CORS } from "@/server/oauth/http";
import { apiCaller, createToolRegistry, type ToolRegistry } from "@/server/tools/registry";

export function toolRegistryFor(actor: Actor, child: boolean): ToolRegistry {
  const app = createApiForActor(actor);
  return createToolRegistry({
    actor,
    child,
    api: apiCaller((request) => runWithActingContext(actor, () => app.fetch(request))),
    fields: getFieldsService(),
    favorites: getFavoritesService(),
    recipes: getRecipesService(),
    interests: getInterestsService(),
    milestones: getMilestonesService(),
    memberInfo: getMemberInfoService(),
  });
}

export async function handleMcp(request: Request): Promise<Response> {
  const actor = await authenticateMcp(request);
  if (actor === "unavailable") {
    return Response.json({ error: "database is not configured" }, { status: 503, headers: OAUTH_CORS });
  }
  if (!actor) {
    const presented = request.headers.has("authorization") || request.headers.has("x-api-key");
    return Response.json(
      { error: "unauthorized" },
      { status: 401, headers: { ...OAUTH_CORS, "WWW-Authenticate": getOAuthServer()?.challenge(presented) ?? "Bearer" } },
    );
  }
  const access = actor.userId ? await resolveAgentAccess(actor) : null;
  if (access && !access.chatEnabled) {
    return Response.json({ error: "AI access is turned off for this account" }, { status: 403, headers: OAUTH_CORS });
  }
  const child = access?.child ?? false;
  // Without a person record, age is unknown, so family tools are withheld.
  const registry = toolRegistryFor(access ? actor : { ...actor, userId: null }, child);
  const handler = createMcpHandler(() => createRegistryServer(registry, agentRules(), child));
  const response = await handler.fetch(request, {
    authInfo: {
      token: "verified",
      clientId: actor.tenantId,
      scopes: ["mcp"],
      extra: { tenantId: actor.tenantId, method: actor.method },
    },
  });
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(OAUTH_CORS)) {
    headers.set(key, value);
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
