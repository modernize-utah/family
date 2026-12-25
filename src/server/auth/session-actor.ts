import { cookies } from "next/headers";
import { auth } from "@/auth";
import type { Actor } from "@/server/auth/actor";
import { ACTING_PERSON_COOKIE, isPersonId, readActingPersonIdFromCookieHeader } from "@/server/auth/proxy-cookie";
import { applyProxyToActor } from "@/server/family/proxy-service";
import { confirmMembership, findTenantIdForUser } from "@/server/db/records";
import { hasDatabase } from "@/server/db/client";

export async function readActingPersonCookie(request?: Request): Promise<string | null> {
  if (request) {
    return readActingPersonIdFromCookieHeader(request.headers.get("cookie"));
  }
  try {
    const store = await cookies();
    const value = store.get(ACTING_PERSON_COOKIE)?.value ?? "";
    return isPersonId(value) ? value : null;
  } catch {
    return null;
  }
}

export async function authenticateSessionActor(request?: Request): Promise<Actor | null> {
  if (!hasDatabase()) {
    return null;
  }
  const session = await auth();
  const userId = session?.user?.id ?? null;
  if (!userId) {
    return null;
  }
  const tenantId = await findTenantIdForUser(userId);
  if (!tenantId || !(await confirmMembership(userId, tenantId))) {
    return null;
  }
  const actor: Actor = { tenantId, userId, method: "session" };
  return applyProxyToActor(actor, await readActingPersonCookie(request));
}
