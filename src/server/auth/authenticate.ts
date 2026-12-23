import type { Actor } from "@/server/auth/actor";
import { hashApiKey, readApiKey, readCredential } from "@/server/auth/credentials";

export type AuthDependencies = {
  findApiKey: (hash: string) => Promise<{ tenantId: string; userId?: string | null } | null>;
  verifyJwt: (token: string) => Promise<{ userId: string; tenantId: string } | null>;
  confirmMembership: (userId: string, tenantId: string) => Promise<boolean>;
};

export async function authenticateRequest(
  request: Request,
  deps: AuthDependencies,
): Promise<Actor | null> {
  const credential = readCredential(request.headers);
  if (!credential) {
    return null;
  }

  if (credential.kind === "api-key") {
    const record = await deps.findApiKey(hashApiKey(credential.token));
    if (!record) {
      return null;
    }
    return { tenantId: record.tenantId, userId: record.userId ?? null, method: "api-key" };
  }

  const claims = await deps.verifyJwt(credential.token);
  if (!claims) {
    return null;
  }
  const member = await deps.confirmMembership(claims.userId, claims.tenantId);
  if (!member) {
    return null;
  }
  return { tenantId: claims.tenantId, userId: claims.userId, method: "jwt" };
}

export async function authenticateApiKey(
  request: Request,
  findApiKey: AuthDependencies["findApiKey"],
): Promise<Actor | null> {
  const token = readApiKey(request.headers);
  if (!token) {
    return null;
  }
  const record = await findApiKey(hashApiKey(token));
  if (!record) {
    return null;
  }
  return { tenantId: record.tenantId, userId: record.userId ?? null, method: "api-key" };
}
