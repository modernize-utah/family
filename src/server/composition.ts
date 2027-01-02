import { authenticateRequest } from "@/server/auth/authenticate";
import { authenticateMcpRequest, signAgentToken } from "@/server/auth/mcp-auth";
import { oauthStore } from "@/server/db/oauth-records";
import { createOAuthServer } from "@/server/oauth/server";
import type { Actor } from "@/server/auth/actor";
import { verifyAccessToken, signAccessToken } from "@/server/auth/jwt";
import { authenticateSessionActor } from "@/server/auth/session-actor";
import { createChatService } from "@/server/chat/chat-service";
import { createFamilyService } from "@/server/family/family-service";
import { applyAgentProxy, createProxyService } from "@/server/family/proxy-service";
import { createNotesService } from "@/server/notes/notes-service";
import { createGamesService } from "@/server/games/games-service";
import { createKnowMeService } from "@/server/games/know-me-service";
import { createFitwordService } from "@/server/games/fitword-service";
import { createYahtzeeService } from "@/server/games/yahtzee-service";
import { createProfileService } from "@/server/profile/profile-service";
import { createFieldsService } from "@/server/privacy/fields-service";
import { createDashboardService } from "@/server/dashboard/dashboard-service";
import { createPaletteService } from "@/server/palette/palette-service";
import { createWeatherService } from "@/server/dashboard/weather-service";
import { createFavoritesService } from "@/server/favorites/favorites-service";
import { createMemberInfoService } from "@/server/member-info/member-info-service";
import { createInterestsService } from "@/server/interests/interests-service";
import { createMilestonesService } from "@/server/milestones/milestones-service";
import { createContactsService } from "@/server/contacts/contacts-service";
import { createExtendedFamilyService } from "@/server/extended-family/extended-family-service";
import { createPedigreeService } from "@/server/pedigree/pedigree-service";
import { contactTransferService } from "@/server/contacts-transfer";
import { createRecipesService } from "@/server/recipes/recipes-service";
import { createTurnService } from "@/server/turns/turn-service";
import { createCalendarService } from "@/server/calendar/calendar-service";
import { createTasksService } from "@/server/tasks/tasks-service";
import { createCanvasService } from "@/server/canvas/canvas-service";
import { createMealsService } from "@/server/meals/meals-service";
import { hasDatabase } from "@/server/db/client";
import {
  confirmMembership,
  findTenantIdForUser,
  findActiveApiKey,
  issueApiKey,
  listApiKeys,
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
  const credentialed = await authenticateRequest(request, {
    findApiKey: findActiveApiKey,
    verifyJwt: verifyAppJwt,
    confirmMembership,
  });
  if (credentialed) {
    return credentialed;
  }
  return authenticateSessionActor(request);
}

export function getOAuthServer() {
  const secret = process.env.AUTH_SECRET;
  if (!hasDatabase() || !secret) {
    return null;
  }
  return createOAuthServer({ store: oauthStore, origin: tokenIssuer(), secret, tenantFor: findTenantIdForUser });
}

export async function authenticateMcp(request: Request): Promise<Actor | "unavailable" | null> {
  const oauth = getOAuthServer();
  if (!oauth) {
    return "unavailable";
  }
  return authenticateMcpRequest(request, {
    secret: process.env.AUTH_SECRET ?? "",
    issuer: tokenIssuer(),
    findApiKey: findActiveApiKey,
    verifyJwt: verifyAppJwt,
    confirmMembership,
    verifyOAuth: oauth.authenticate,
    applyProxy: applyAgentProxy,
  });
}

export async function issueAgentToken(actor: Actor): Promise<string | null> {
  const secret = process.env.AUTH_SECRET;
  const signedIn = actor.signedInUserId ?? actor.userId;
  const signedInTenantId = signedIn ? await findTenantIdForUser(signedIn) : null;
  return secret && signedInTenantId ? signAgentToken(actor, { secret, issuer: tokenIssuer(), signedInTenantId }) : null;
}

export function getNotesService() {
  return createNotesService();
}

export function getGamesService() {
  return createGamesService();
}

export function getKnowMeService() {
  return createKnowMeService();
}

export function getFitwordService() {
  return createFitwordService();
}

export function getYahtzeeService() {
  return createYahtzeeService();
}

export function getProfileService() {
  return createProfileService();
}

export function getFamilyService() {
  return createFamilyService();
}

export function getChatService() {
  return createChatService({ fields: createFieldsService() });
}

export function getProxyService() {
  return createProxyService({ fields: createFieldsService() });
}

export function getFieldsService() {
  return createFieldsService();
}

export function getFavoritesService() {
  return createFavoritesService();
}

export function getMemberInfoService() {
  return createMemberInfoService();
}

export function getInterestsService() {
  return createInterestsService();
}

export function getMilestonesService() {
  return createMilestonesService();
}

export function getContactsService() {
  return createContactsService();
}

export function getExtendedFamilyService() {
  return createExtendedFamilyService(getFamilyService());
}

export function getPedigreeService() {
  return createPedigreeService(getFamilyService(), getExtendedFamilyService());
}

export function getContactTransferService() {
  return contactTransferService(getFamilyService());
}

export function getRecipesService() {
  return createRecipesService(undefined, async (actor) => {
    const { resolveAgentAccess } = await import("@/server/ai/access");
    const access = await resolveAgentAccess(actor);
    return { child: access?.child ?? true, enabled: access?.chatEnabled ?? false };
  });
}

export function getDashboardService() {
  return createDashboardService();
}

export function getPaletteService() {
  return createPaletteService({
    suggest: async (actor, palette, previous) => (await import("@/server/palette/ai-model")).aiSuggester(actor, palette, previous),
  });
}

export function getWeatherService() {
  return createWeatherService();
}

export function getTurnService() {
  return createTurnService();
}

export function getCalendarService() {
  return createCalendarService();
}

export function getTasksService() {
  return createTasksService();
}

export function getCanvasService() {
  return createCanvasService();
}

export function getMealsService() {
  return createMealsService({ calendar: createCalendarService(), fields: createFieldsService() });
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
