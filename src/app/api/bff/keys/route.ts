import { jsonError, readBody, withAgentSession } from "@/server/ai/route";
import { isProxying } from "@/server/auth/actor";
import { isResponse, requireSessionActor } from "@/server/auth/require-session";
import { issueApiKey, listApiKeys, revokeApiKey } from "@/server/db/records";

export async function GET() {
  const actor = await requireSessionActor();
  if (isResponse(actor)) {
    return actor;
  }
  if (isProxying(actor) && !actor.actingUserId) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  const keys = await listApiKeys(actor.tenantId);
  return Response.json({ keys });
}

export async function POST(request: Request) {
  const actor = await requireSessionActor();
  if (isResponse(actor)) {
    return actor;
  }
  if (isProxying(actor) && !actor.actingUserId) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as { name?: string } | null;
  const name = typeof body?.name === "string" && body.name.trim() ? body.name.trim() : "external";
  const key = await issueApiKey(actor.tenantId, name, actor.userId);
  return Response.json({ token: key.token, prefix: key.prefix }, { status: 201 });
}

export function DELETE(request: Request) {
  return withAgentSession(request, async (actor) => {
    if (isProxying(actor) && !actor.actingUserId) {
      return jsonError("forbidden", 403);
    }
    const body = (await readBody(request)) as { id?: unknown } | null;
    if (typeof body?.id !== "string" || !(await revokeApiKey(actor.tenantId, body.id))) {
      return jsonError("API key not found", 404);
    }
    return new Response(null, { status: 204 });
  });
}
