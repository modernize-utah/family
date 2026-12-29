import type { Actor } from "@/server/auth/actor";
import { authenticateRequest, type AuthDependencies } from "@/server/auth/authenticate";
import { readCredential } from "@/server/auth/credentials";
import { signAccessToken, verifyAccessToken } from "@/server/auth/jwt";

export const agentAudience = (issuer: string) => `${issuer}#agent`;

/** Short-lived token the in-app agent uses to call MCP for the signed-in session. */
export function signAgentToken(actor: Actor, options: { secret: string; issuer: string; signedInTenantId: string }) {
  return signAccessToken(
    {
      sub: actor.signedInUserId ?? actor.userId ?? "",
      tenantId: options.signedInTenantId,
      ...(actor.actingPersonId ? { actingPersonId: actor.actingPersonId } : {}),
    },
    { secret: options.secret, issuer: options.issuer, audience: agentAudience(options.issuer), ttlSeconds: 10 * 60 },
  );
}

export type McpAuthDependencies = AuthDependencies & {
  secret: string;
  issuer: string;
  verifyOAuth: (token: string) => Promise<{ userId: string; tenantId: string } | null>;
  applyProxy: (actor: Actor, personId: string) => Promise<Actor | null>;
};

/** MCP accepts bearer credentials only. Browser cookies are ignored. */
export async function authenticateMcpRequest(request: Request, deps: McpAuthDependencies): Promise<Actor | null> {
  const credential = readCredential(request.headers);
  if (!credential) {
    return null;
  }
  if (credential.kind === "api-key") {
    return authenticateRequest(request, deps);
  }
  const agent = verifyAccessToken(credential.token, deps.secret, {
    issuer: deps.issuer,
    audience: agentAudience(deps.issuer),
  });
  if (agent) {
    if (!(await deps.confirmMembership(agent.sub, agent.tenantId))) {
      return null;
    }
    const actor: Actor = { tenantId: agent.tenantId, userId: agent.sub, method: "jwt" };
    return agent.actingPersonId ? deps.applyProxy(actor, agent.actingPersonId) : actor;
  }
  const oauth = await deps.verifyOAuth(credential.token);
  if (oauth) {
    return (await deps.confirmMembership(oauth.userId, oauth.tenantId)) ? { ...oauth, method: "oauth" } : null;
  }
  return authenticateRequest(request, deps);
}
