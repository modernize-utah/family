import type { Actor } from "@/server/auth/actor";
import { readCredential } from "@/server/auth/credentials";
import { appOrigin } from "@/server/auth/origin";
import { hasDatabase } from "@/server/db/client";
import { mobileAuthStore } from "@/server/db/mobile-auth-records";
import { confirmMembership, findTenantIdForUser } from "@/server/db/records";
import { createMobileAuthServer, type MobileAuthServer } from "@/server/mobile/server";

export function getMobileAuthServer(): MobileAuthServer | null {
  const secret = process.env.AUTH_SECRET;
  if (!hasDatabase() || !secret) {
    return null;
  }
  return createMobileAuthServer({
    store: mobileAuthStore,
    origin: appOrigin(),
    secret,
    tenantFor: findTenantIdForUser,
    confirmMembership,
    allowCustomScheme: process.env.MOBILE_ALLOW_CUSTOM_SCHEME !== "false",
  });
}

/** True when the caller presented a credential, valid or not. Such requests never use cookies. */
export function presentsCredential(headers: Headers): boolean {
  return headers.has("x-api-key") || /^Bearer(\s|$)/i.test(headers.get("authorization")?.trim() ?? "");
}

export async function authenticateMobile(request: Request): Promise<Actor | null> {
  const credential = readCredential(request.headers);
  if (credential?.kind !== "jwt") {
    return null;
  }
  return (await getMobileAuthServer()?.authenticate(credential.token)) ?? null;
}
