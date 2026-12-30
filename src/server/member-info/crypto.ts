import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";

/** Encrypted payload stored in a JSONB column. */
export type Envelope = { v: 1; kid: string; iv: string; tag: string; data: string };

type Keyring = { active: string; keys: Map<string, Buffer> };

let cached: { source: string; ring: Keyring } | null = null;

function decodeKey(id: string, encoded: string): Buffer {
  const key = /^[a-f0-9]{64}$/i.test(encoded) ? Buffer.from(encoded, "hex") : Buffer.from(encoded, "base64");
  if (key.length !== 32) throw new Error(`MEMBER_INFO_ENCRYPTION_KEYS entry "${id}" must be 32 random bytes`);
  return key;
}

/** Parses "id:key,olderId:olderKey". The first key encrypts; the rest only decrypt. */
export function parseKeyring(source: string): Keyring {
  const keys = new Map<string, Buffer>();
  for (const part of source.split(",").map((item) => item.trim()).filter(Boolean)) {
    const split = part.indexOf(":");
    const id = part.slice(0, split);
    if (split < 1 || !/^[A-Za-z0-9_-]{1,32}$/.test(id) || keys.has(id)) {
      throw new Error('MEMBER_INFO_ENCRYPTION_KEYS must look like "k1:<base64 key>" with unique IDs');
    }
    keys.set(id, decodeKey(id, part.slice(split + 1)));
  }
  const [active] = keys.keys();
  if (!active) throw new Error("MEMBER_INFO_ENCRYPTION_KEYS is empty");
  return { active, keys };
}

function keyring(): Keyring {
  const configured = process.env.MEMBER_INFO_ENCRYPTION_KEYS?.trim();
  if (configured) {
    if (cached?.source !== configured) cached = { source: configured, ring: parseKeyring(configured) };
    return cached.ring;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("MEMBER_INFO_ENCRYPTION_KEYS is required to protect important information");
  }
  const fallback = `dev:${process.env.AUTH_SECRET?.trim() || "family-local-development"}`;
  if (cached?.source !== fallback) {
    cached = { source: fallback, ring: { active: "dev", keys: new Map([["dev", scryptSync(fallback, "family-member-info", 32)]]) } };
  }
  return cached.ring;
}

function seal(plain: Buffer, context: string) {
  const ring = keyring();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", ring.keys.get(ring.active)!, iv);
  cipher.setAAD(Buffer.from(`v1|${ring.active}|${context}`));
  const data = Buffer.concat([cipher.update(plain), cipher.final()]);
  return { kid: ring.active, iv, tag: cipher.getAuthTag(), data };
}

function open(sealed: { kid: string; iv: Buffer; tag: Buffer; data: Buffer }, context: string): Buffer {
  const key = keyring().keys.get(sealed.kid);
  if (!key) throw new Error(`No encryption key "${sealed.kid}" is configured`);
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, sealed.iv, { authTagLength: 16 });
    decipher.setAAD(Buffer.from(`v1|${sealed.kid}|${context}`));
    decipher.setAuthTag(sealed.tag);
    return Buffer.concat([decipher.update(sealed.data), decipher.final()]);
  } catch {
    throw new Error("Encrypted information could not be read");
  }
}

/** `context` names the row and column, so ciphertext cannot be moved elsewhere. */
export function encryptText(plain: string, context: string): string {
  if (!plain) return "";
  const { kid, iv, tag, data } = seal(Buffer.from(plain, "utf8"), context);
  return ["v1", kid, iv.toString("base64url"), tag.toString("base64url"), data.toString("base64url")].join(":");
}

export function decryptText(stored: string, context: string): string {
  if (!stored) return "";
  const [version, kid, iv, tag, data] = stored.split(":");
  if (version !== "v1" || !kid || !iv || !tag || !data) throw new Error("Encrypted information could not be read");
  return open({ kid, iv: Buffer.from(iv, "base64url"), tag: Buffer.from(tag, "base64url"), data: Buffer.from(data, "base64url") }, context).toString("utf8");
}

export function encryptJson(value: unknown, context: string): Envelope {
  const { kid, iv, tag, data } = seal(Buffer.from(JSON.stringify(value), "utf8"), context);
  return { v: 1, kid, iv: iv.toString("base64url"), tag: tag.toString("base64url"), data: data.toString("base64url") };
}

export function decryptJson<T>(stored: unknown, context: string): T {
  const envelope = stored as Partial<Envelope> | null;
  if (!envelope || envelope.v !== 1 || !envelope.kid || !envelope.iv || !envelope.tag || !envelope.data) {
    throw new Error("Encrypted information could not be read");
  }
  const plain = open(
    { kid: envelope.kid, iv: Buffer.from(envelope.iv, "base64url"), tag: Buffer.from(envelope.tag, "base64url"), data: Buffer.from(envelope.data, "base64url") },
    context,
  );
  return JSON.parse(plain.toString("utf8")) as T;
}

export function encryptBytes(plain: Buffer, context: string): Uint8Array<ArrayBuffer> {
  const { kid, iv, tag, data } = seal(plain, context);
  const id = Buffer.from(kid);
  return new Uint8Array(Buffer.concat([Buffer.from([1, id.length]), id, iv, tag, data]));
}

export function decryptBytes(stored: Uint8Array, context: string): Buffer {
  const buffer = Buffer.from(stored);
  const start = 2 + (buffer[1] ?? 0);
  if (buffer[0] !== 1 || buffer.length < start + 28) throw new Error("Encrypted information could not be read");
  return open(
    {
      kid: buffer.subarray(2, start).toString(),
      iv: buffer.subarray(start, start + 12),
      tag: buffer.subarray(start + 12, start + 28),
      data: buffer.subarray(start + 28),
    },
    context,
  );
}

export function newShareToken(): string {
  return randomBytes(32).toString("base64url");
}

export function isShareToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

export function hashShareToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
