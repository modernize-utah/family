import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import { cookieMutationAllowed } from "@/server/auth/origin";
import { authenticateSessionActor } from "@/server/auth/session-actor";

export function sessionTokenFromCookie(header: string | null): string | null {
  const cookies = new Map<string, string>();
  for (const part of (header ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index > 0) {
      cookies.set(part.slice(0, index).trim(), part.slice(index + 1).trim());
    }
  }
  const name = process.env.NODE_ENV === "production" ? "__Secure-authjs.session-token" : "authjs.session-token";
  const value = cookies.get(name);
  if (!value) {
    return null;
  }
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

export async function withPushSession(
  request: Request,
  run: (actor: Actor, sessionToken: string | null) => Promise<Response> | Response,
): Promise<Response> {
  const actor = await authenticateSessionActor(request);
  if (!actor) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!cookieMutationAllowed(request)) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  try {
    return await run(actor, sessionTokenFromCookie(request.headers.get("cookie")));
  } catch (error) {
    const mapped = apiError(error);
    if (mapped) {
      return Response.json(mapped.body, { status: mapped.status });
    }
    console.error("Push route failed", error instanceof Error ? error.name : "unknown error");
    return Response.json({ error: "Something went wrong" }, { status: 500 });
  }
}
