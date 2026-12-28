import { isProxying } from "@/server/auth/actor";
import { isResponse, requireSessionActor } from "@/server/auth/require-session";
import { signAccessToken } from "@/server/auth/jwt";
import { appTokenIssuer } from "@/server/composition";

const ttlSeconds = 15 * 60;

export async function POST() {
  const actor = await requireSessionActor();
  if (isResponse(actor)) {
    return actor;
  }
  if (isProxying(actor) && !actor.actingUserId) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  const secret = process.env.AUTH_SECRET;
  if (!secret || !actor.userId) {
    return Response.json({ error: "database is not configured" }, { status: 503 });
  }
  const issuer = appTokenIssuer();
  const token = signAccessToken(
    { sub: actor.userId, tenantId: actor.tenantId },
    { secret, issuer, audience: issuer, ttlSeconds },
  );
  return Response.json({ token, tokenType: "Bearer", expiresIn: ttlSeconds });
}
