import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { CANVAS_CALLBACK_PATH, CANVAS_OAUTH_COOKIE, CANVAS_SCOPES } from "@/server/canvas/constants";
import { canvasOrigin } from "@/server/canvas/host";
import type { CanvasOAuthState } from "@/server/canvas/types";
import { appOrigin } from "@/server/auth/origin";

export function canvasCallbackUrl(): string {
  return `${appOrigin()}${CANVAS_CALLBACK_PATH}`;
}

export function createCanvasOAuthState(): string {
  return randomBytes(24).toString("base64url");
}

export function canvasAuthorizeUrl(input: { host: string; clientId: string; state: string }): string {
  const url = new URL(`${canvasOrigin(input.host)}/login/oauth2/auth`);
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", canvasCallbackUrl());
  url.searchParams.set("state", input.state);
  url.searchParams.set("scope", CANVAS_SCOPES.join(" "));
  return url.toString();
}

function oauthSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret) {
    throw new Error("AUTH_SECRET is required for Canvas OAuth");
  }
  return secret;
}

export function signCanvasOAuthCookie(payload: CanvasOAuthState): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const mac = createHmac("sha256", oauthSecret()).update(body).digest("base64url");
  return `${body}.${mac}`;
}

export function readCanvasOAuthCookie(value: string | undefined): CanvasOAuthState | null {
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
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as CanvasOAuthState;
    if (!payload.state || !payload.userId || !payload.personId || !payload.familyId || !payload.host || !payload.hostId) {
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

export function canvasOAuthCookie(value: string | null): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  if (!value) {
    return `${CANVAS_OAUTH_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
  }
  return `${CANVAS_OAUTH_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secure}`;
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
