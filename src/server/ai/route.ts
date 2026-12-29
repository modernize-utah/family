import { apiError } from "@/server/api/errors";
import { runWithActingContext } from "@/server/auth/acting-context";
import type { Actor } from "@/server/auth/actor";
import { cookieMutationAllowed } from "@/server/auth/origin";
import { authenticateSessionActor } from "@/server/auth/session-actor";

export function jsonError(error: string, status: number) {
  return Response.json({ error }, { status });
}

/** Wraps a session-only handler for the in-app agent. */
export async function withAgentSession(
  request: Request,
  run: (actor: Actor) => Promise<Response | object>,
): Promise<Response> {
  const actor = await authenticateSessionActor(request);
  if (!actor) {
    return jsonError("unauthorized", 401);
  }
  if (!cookieMutationAllowed(request)) {
    return jsonError("forbidden", 403);
  }
  try {
    const result = await runWithActingContext(actor, () => run(actor));
    return result instanceof Response ? result : Response.json(result);
  } catch (error) {
    const mapped = apiError(error);
    if (mapped) {
      return Response.json(mapped.body, { status: mapped.status });
    }
    console.error("Agent route failed", error instanceof Error ? error.message : "unknown error");
    return jsonError("Something went wrong", 500);
  }
}

export const readBody = (request: Request): Promise<unknown> => request.json().catch(() => null);
