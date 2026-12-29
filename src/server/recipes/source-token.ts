import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ValidationError } from "@/server/tenancy/errors";

const SOURCE_TTL_MS = 12 * 60 * 60 * 1000;
export const UPLOAD_TTL_MS = 30 * 60 * 1000;

function sign(purpose: string, payload: string): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret) {
    throw new Error("AUTH_SECRET is required to import recipes");
  }
  return createHmac("sha256", secret).update(`recipe-${purpose}:${payload}`).digest("base64url");
}

function matches(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type TokenOwner = { personId: string; familyId: string };
/** `dish` is a temporary photo taken from the source page. */
export type SignedSource = { kind: "source" | "photo"; url: string | null; images: string[]; dish?: string };

type Payload = SignedSource & TokenOwner & { exp: number };

const EXPIRED = "This import has expired. Import the recipe again.";

export function signSource(owner: TokenOwner, source: SignedSource, now = Date.now()): string {
  const payload: Payload = { ...source, personId: owner.personId, familyId: owner.familyId, exp: now + SOURCE_TTL_MS };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign("source", body)}`;
}

export function readSource(owner: TokenOwner, token: unknown, kind: SignedSource["kind"], now = Date.now()): SignedSource {
  if (typeof token !== "string" || token.length > 8000) {
    throw new ValidationError("That import is not valid");
  }
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined || !matches(signature, sign("source", body))) {
    throw new ValidationError("That import is not valid");
  }
  const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Payload;
  if (payload.kind !== kind || payload.personId !== owner.personId || payload.familyId !== owner.familyId) {
    throw new ValidationError("That import is not valid");
  }
  if (payload.exp < now) {
    throw new ValidationError(EXPIRED);
  }
  return { kind, url: payload.url, images: payload.images, ...(payload.dish ? { dish: payload.dish } : {}) };
}

/** A short ID for an upload link, bound to the person who asked for it. */
export function createUploadId(owner: TokenOwner, now = Date.now()) {
  const expiresAt = now + UPLOAD_TTL_MS;
  const body = `${randomBytes(9).toString("hex")}-${Math.floor(expiresAt / 1000).toString(36)}`;
  return { id: `${body}-${uploadSignature(owner, body)}`, expiresAt };
}

function uploadSignature(owner: TokenOwner, body: string) {
  return sign("upload", `${owner.familyId}:${owner.personId}:${body}`).slice(0, 22);
}

export function readUploadId(owner: TokenOwner, id: unknown, now = Date.now()): string {
  const match = typeof id === "string" ? /^(([a-f0-9]{18})-([a-z0-9]{1,10}))-([A-Za-z0-9_-]{22})$/.exec(id) : null;
  if (!match || !matches(match[4], uploadSignature(owner, match[1]))) {
    throw new ValidationError("This upload link is not valid for your account");
  }
  if (parseInt(match[3], 36) * 1000 < now) {
    throw new ValidationError("This upload link has expired. Ask for a new one.");
  }
  return match[2];
}
