import { createHash, randomBytes } from "node:crypto";
import { MINDREADER_CODE_LENGTH, normalizeGameCode } from "@/lib/mindreader";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function hashGameSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function hashGameCode(code: string): string {
  return hashGameSecret(normalizeGameCode(code));
}

export function newGameCode(): string {
  const bytes = randomBytes(MINDREADER_CODE_LENGTH);
  let code = "";
  for (const byte of bytes) {
    code += ALPHABET[byte % ALPHABET.length];
  }
  return code;
}

export function newPlayerToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashIp(ip: string): string {
  return hashGameSecret(ip || "unknown");
}
