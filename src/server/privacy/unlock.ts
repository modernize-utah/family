import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { UNLOCK_COOKIE } from "@/server/privacy/constants";

function secret(): string {
  const value = process.env.AUTH_SECRET?.trim();
  if (!value) {
    throw new Error("AUTH_SECRET is required to unlock secret fields");
  }
  return value;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function createUnlockGrant(userId: string, personId: string): string {
  const nonce = randomBytes(18).toString("base64url");
  const payload = `${userId}.${personId}.${nonce}`;
  return `${payload}.${sign(payload)}`;
}

export function readUnlockGrant(cookieHeader: string | null, userId: string, personId: string): boolean {
  const raw = readCookie(cookieHeader, UNLOCK_COOKIE);
  if (!raw) {
    return false;
  }
  const parts = raw.split(".");
  if (parts.length !== 4) {
    return false;
  }
  const [cookieUser, cookiePerson, nonce, signature] = parts;
  if (!cookieUser || !cookiePerson || !nonce || !signature) {
    return false;
  }
  const payload = `${cookieUser}.${cookiePerson}.${nonce}`;
  const expected = sign(payload);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    return false;
  }
  return cookieUser === userId && cookiePerson === personId;
}

export function unlockCookie(value: string | null): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  if (!value) {
    return `${UNLOCK_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
  }
  return `${UNLOCK_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax${secure}`;
}

function readCookie(header: string | null, name: string): string | null {
  if (!header) {
    return null;
  }
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) {
      return rest.join("=");
    }
  }
  return null;
}
