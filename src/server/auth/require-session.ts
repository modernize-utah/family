import "server-only";
import { auth } from "@/auth";
import type { Actor } from "@/server/auth/actor";
import { hasDatabase } from "@/server/db/client";
import { confirmMembership, findTenantIdForUser } from "@/server/db/records";

export async function requireSessionActor(): Promise<Actor | Response> {
  if (!process.env.AUTH_SECRET || !hasDatabase()) {
    return Response.json({ error: "database is not configured" }, { status: 503 });
  }
  const session = await auth();
  const userId = session?.user?.id ?? null;
  if (!userId) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const tenantId = await findTenantIdForUser(userId);
  if (!tenantId || !(await confirmMembership(userId, tenantId))) {
    return Response.json({ error: "select a tenant" }, { status: 409 });
  }
  return { tenantId, userId, method: "session" };
}

export function isResponse(value: Actor | Response): value is Response {
  return value instanceof Response;
}
