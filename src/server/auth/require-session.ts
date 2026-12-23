import "server-only";
import { auth } from "@/auth";
import type { Actor } from "@/server/auth/actor";
import { hasDatabase } from "@/server/db/client";
import { confirmMembership, findTenantIdForUser } from "@/server/db/records";

export async function requireSessionUser(): Promise<{ userId: string } | Response> {
  if (!process.env.AUTH_SECRET || !hasDatabase()) {
    return Response.json({ error: "database is not configured" }, { status: 503 });
  }
  const session = await auth();
  const userId = session?.user?.id ?? null;
  if (!userId) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return { userId };
}

export async function requireSessionActor(): Promise<Actor | Response> {
  const user = await requireSessionUser();
  if (user instanceof Response) {
    return user;
  }
  const tenantId = await findTenantIdForUser(user.userId);
  if (!tenantId || !(await confirmMembership(user.userId, tenantId))) {
    return Response.json({ error: "select a tenant" }, { status: 409 });
  }
  return { tenantId, userId: user.userId, method: "session" };
}

export function isResponse(value: Actor | { userId: string } | Response): value is Response {
  return value instanceof Response;
}
