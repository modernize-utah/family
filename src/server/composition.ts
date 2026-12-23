import { authenticateApiKey, authenticateRequest } from "@/server/auth/authenticate";
import type { Actor } from "@/server/auth/actor";
import { verifyAccessToken, signAccessToken } from "@/server/auth/jwt";
import { createChatService } from "@/server/chat/chat-service";
import { createFamilyService } from "@/server/family/family-service";
import { createNotesService } from "@/server/notes/notes-service";
import { createProfileService } from "@/server/profile/profile-service";
import { hasDatabase } from "@/server/db/client";
import {
  confirmMembership,
  createTenantNote,
  findActiveApiKey,
  findTenantIdForUser,
  issueApiKey,
  listApiKeys,
  listTenantNotes,
} from "@/server/db/records";
import { auth } from "@/auth";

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

async function authenticateSession(): Promise<Actor | null> {
  const session = await auth();
  const userId = session?.user?.id ?? null;
  if (!userId) {
    return null;
  }
  const tenantId = await findTenantIdForUser(userId);
  if (!tenantId || !(await confirmMembership(userId, tenantId))) {
    return null;
  }
  return { tenantId, userId, method: "session" };
}

export async function authenticateProduction(request: Request): Promise<Actor | "unavailable" | null> {
  if (!hasDatabase() || !process.env.AUTH_SECRET) {
    return "unavailable";
  }
  const credentialed = await authenticateRequest(request, {
    findApiKey: findActiveApiKey,
    verifyJwt: verifyAppJwt,
    confirmMembership,
  });
  if (credentialed) {
    return credentialed;
  }
  return authenticateSession();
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

export function getProfileService() {
  return createProfileService();
}

export function getFamilyService() {
  return createFamilyService();
}

export function getChatService() {
  return createChatService();
}

export async function issueSessionToken(actor: Actor) {
  const secret = process.env.AUTH_SECRET;
  if (!secret || !actor.userId) {
    throw new Error("database is not configured");
  }
  const issuer = tokenIssuer();
  const ttlSeconds = 15 * 60;
  const token = signAccessToken(
    { sub: actor.userId, tenantId: actor.tenantId },
    { secret, issuer, audience: issuer, ttlSeconds },
  );
  return { token, tokenType: "Bearer", expiresIn: ttlSeconds };
}

export function appTokenIssuer() {
  return tokenIssuer();
}

export async function listSessionKeys(actor: Actor) {
  return listApiKeys(actor.tenantId);
}

export async function createSessionKey(actor: Actor, name: string) {
  const key = await issueApiKey(actor.tenantId, name, actor.userId);
  return { token: key.token, prefix: key.prefix };
}
