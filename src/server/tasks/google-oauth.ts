import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { GOOGLE_TASKS_CALLBACK_PATH, GOOGLE_TASKS_OAUTH_COOKIE, GOOGLE_TASKS_SCOPES } from "@/server/tasks/constants";
import { appOrigin } from "@/server/auth/origin";

export type GoogleTasksOAuthState = {
  state: string;
  verifier: string;
  userId: string;
  personId: string;
  familyId: string;
  exp: number;
};

export function googleTasksConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}

export function googleTasksCallbackUrl(): string {
  return `${appOrigin()}${GOOGLE_TASKS_CALLBACK_PATH}`;
}

export function createPkcePair() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge, state: randomBytes(24).toString("base64url") };
}

export function googleTasksAuthorizeUrl(input: { state: string; challenge: string }): string {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!clientId) {
    throw new Error("Google Tasks is not configured");
  }
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", googleTasksCallbackUrl());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_TASKS_SCOPES.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", input.state);
  url.searchParams.set("code_challenge", input.challenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

function oauthSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret) {
    throw new Error("AUTH_SECRET is required for Google Tasks OAuth");
  }
  return secret;
}

export function signGoogleTasksOAuthCookie(payload: GoogleTasksOAuthState): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const mac = createHmac("sha256", oauthSecret()).update(body).digest("base64url");
  return `${body}.${mac}`;
}

export function readGoogleTasksOAuthCookie(value: string | undefined): GoogleTasksOAuthState | null {
  if (!value) {
    return null;
  }
  const [body, mac] = value.split(".");
  if (!body || !mac) {
    return null;
  }
  const expected = createHmac("sha256", oauthSecret()).update(body).digest("base64url");
  const left = Buffer.from(mac);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as GoogleTasksOAuthState;
    if (!payload.state || !payload.verifier || !payload.userId || !payload.personId || !payload.familyId) {
      return null;
    }
    if (payload.exp * 1000 <= Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function googleTasksOAuthCookie(value: string | null): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  if (!value) {
    return `${GOOGLE_TASKS_OAUTH_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
  }
  return `${GOOGLE_TASKS_OAUTH_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secure}`;
}

export function readCookieValue(header: string | null, name: string): string | undefined {
  if (!header) {
    return undefined;
  }
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) {
      return rest.join("=");
    }
  }
  return undefined;
}
