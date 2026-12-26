import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const VERSION = "v1";

function encryptionKey(): Buffer {
  const configured = process.env.FIELD_ENCRYPTION_KEY?.trim();
  if (configured) {
    const raw = Buffer.from(configured, configured.length === 64 && /^[a-f0-9]+$/i.test(configured) ? "hex" : "utf8");
    if (raw.length === 32) {
      return raw;
    }
    return createHash("sha256").update(configured).digest();
  }
  const fallback = process.env.AUTH_SECRET?.trim();
  if (!fallback) {
    throw new Error("FIELD_ENCRYPTION_KEY or AUTH_SECRET is required to protect secret fields");
  }
  return scryptSync(fallback, "family-field-encryption", 32);
}

export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${VERSION}:${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function decryptSecret(payload: string): string {
  const [version, ivPart, tagPart, dataPart] = payload.split(":");
  if (version !== VERSION || !ivPart || !tagPart || !dataPart) {
    throw new Error("Secret value could not be read");
  }
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivPart, "base64url"));
  decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(dataPart, "base64url")), decipher.final()]).toString("utf8");
}

export function hashPin(pin: string, salt = randomBytes(16).toString("base64url")): string {
  const hash = scryptSync(pin, salt, 32).toString("base64url");
  return `${salt}:${hash}`;
}

export function verifyPin(pin: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) {
    return false;
  }
  const next = scryptSync(pin, salt, 32);
  const prev = Buffer.from(hash, "base64url");
  return prev.length === next.length && timingSafeEqual(prev, next);
}

export function newTokenNonce(): string {
  return randomBytes(12).toString("base64url");
}

export function fieldToken(personId: string, fieldId: string, nonce: string): string {
  return `{{field:${personId}:${fieldId}:${nonce}}}`;
}

export function parseFieldToken(token: string): { personId: string; fieldId: string; nonce: string } | null {
  const match = /^\{\{field:([^:}]+):([^:}]+):([^:}]+)\}\}$/.exec(token.trim());
  if (!match) {
    return null;
  }
  return { personId: match[1], fieldId: match[2], nonce: match[3] };
}
