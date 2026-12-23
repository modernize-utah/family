import { authenticateApiKey, authenticateRequest } from "@/server/auth/authenticate";
import type { Actor } from "@/server/auth/actor";
import { verifyAccessToken } from "@/server/auth/jwt";
import { createNotesService } from "@/server/notes/notes-service";
import { hasDatabase } from "@/server/db/client";
import {
  confirmMembership,
  createTenantNote,
  findActiveApiKey,
  listTenantNotes,
} from "@/server/db/records";

function tokenIssuer() {
  return process.env.AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
}

export async function verifyAppJwt(token: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    return null;
  }
  const issuer = tokenIssuer();
  const claims = verifyAccessToken(token, secret, { issuer, audience: issuer });
  if (!claims) {
    return null;
  }
  return { userId: claims.sub, tenantId: claims.tenantId };
}

export async function authenticateProduction(request: Request): Promise<Actor | "unavailable" | null> {
  if (!hasDatabase() || !process.env.AUTH_SECRET) {
    return "unavailable";
  }
  return authenticateRequest(request, {
    findApiKey: findActiveApiKey,
    verifyJwt: verifyAppJwt,
    confirmMembership,
  });
}

export async function authenticateMcp(request: Request): Promise<Actor | "unavailable" | null> {
  if (!hasDatabase()) {
    return "unavailable";
  }
  return authenticateApiKey(request, findActiveApiKey);
}

export function getNotesService() {
  return createNotesService({
    list: listTenantNotes,
    create: createTenantNote,
  });
}

export function appTokenIssuer() {
  return tokenIssuer();
}
