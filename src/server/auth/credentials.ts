import { createHash, randomBytes } from "node:crypto";

export type Credential = { kind: "api-key" | "jwt"; token: string };

export function hashApiKey(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateApiKey(): { token: string; prefix: string; hash: string } {
  const token = `wak_${randomBytes(32).toString("base64url")}`;
  return {
    token,
    prefix: token.slice(0, 12),
    hash: hashApiKey(token),
  };
}

export function readCredential(headers: Headers): Credential | null {
  const headerKey = headers.get("x-api-key")?.trim();
  if (headerKey) {
    return headerKey.startsWith("wak_") ? { kind: "api-key", token: headerKey } : null;
  }

  const authorization = headers.get("authorization")?.trim();
  if (!authorization) {
    return null;
  }

  const match = /^Bearer\s+(\S+)$/i.exec(authorization);
  if (!match) {
    return null;
  }

  const token = match[1];
  if (token.startsWith("wak_")) {
    return { kind: "api-key", token };
  }
  if (token.split(".").length === 3) {
    return { kind: "jwt", token };
  }
  return null;
}

export function readApiKey(headers: Headers): string | null {
  const credential = readCredential(headers);
  return credential?.kind === "api-key" ? credential.token : null;
}
