import { isResponse, requireSessionActor } from "@/server/auth/require-session";
import { issueApiKey, listApiKeys } from "@/server/db/records";

export async function GET() {
  const actor = await requireSessionActor();
  if (isResponse(actor)) {
    return actor;
  }
  const keys = await listApiKeys(actor.tenantId);
  return Response.json({ keys });
}

export async function POST(request: Request) {
  const actor = await requireSessionActor();
  if (isResponse(actor)) {
    return actor;
  }
  const body = (await request.json().catch(() => null)) as { name?: string } | null;
  const name = typeof body?.name === "string" && body.name.trim() ? body.name.trim() : "external";
  const key = await issueApiKey(actor.tenantId, name, actor.userId);
  return Response.json({ token: key.token, prefix: key.prefix }, { status: 201 });
}
