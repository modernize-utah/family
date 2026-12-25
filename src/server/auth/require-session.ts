import "server-only";
import { auth } from "@/auth";
import type { Actor } from "@/server/auth/actor";
import { authenticateSessionActor } from "@/server/auth/session-actor";
import { hasDatabase } from "@/server/db/client";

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
  const actor = await authenticateSessionActor();
  if (!actor) {
    return Response.json({ error: "select a tenant" }, { status: 409 });
  }
  return actor;
}

export function isResponse(value: Actor | { userId: string } | Response): value is Response {
  return value instanceof Response;
}
