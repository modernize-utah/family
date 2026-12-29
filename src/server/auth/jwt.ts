import { createHmac, timingSafeEqual } from "node:crypto";

export type AccessClaims = {
  sub: string;
  tenantId: string;
  /** Member the signed-in user has switched to. Only set on in-app agent tokens. */
  actingPersonId?: string;
  /** OAuth grant that issued this token. */
  grantId?: string;
};

type JwtClaims = AccessClaims & {
  iss: string;
  aud: string;
  iat: number;
  exp: number;
  typ: "access";
};

function encode(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function sign(unsigned: string, secret: string): string {
  return createHmac("sha256", secret).update(unsigned).digest("base64url");
}

export function signAccessToken(
  claims: AccessClaims,
  options: { secret: string; issuer: string; audience: string; ttlSeconds: number; now?: Date },
): string {
  const now = Math.floor((options.now ?? new Date()).getTime() / 1000);
  const payload: JwtClaims = {
    ...claims,
    iss: options.issuer,
    aud: options.audience,
    iat: now,
    exp: now + options.ttlSeconds,
    typ: "access",
  };
  const header = encode({ alg: "HS256", typ: "JWT" });
  const body = encode(payload);
  const unsigned = `${header}.${body}`;
  return `${unsigned}.${sign(unsigned, options.secret)}`;
}

export function verifyAccessToken(
  token: string,
  secret: string,
  expected: { issuer: string; audience: string; now?: Date },
): AccessClaims | null {
  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }
  const [header, body, signature] = parts;
  if (!header || !body || !signature) {
    return null;
  }
  const expectedSignature = sign(`${header}.${body}`, secret);
  const left = Buffer.from(signature);
  const right = Buffer.from(expectedSignature);
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as JwtClaims;
    const now = Math.floor((expected.now ?? new Date()).getTime() / 1000);
    if (
      parsed.iss !== expected.issuer ||
      parsed.aud !== expected.audience ||
      parsed.typ !== "access" ||
      parsed.exp <= now
    ) {
      return null;
    }
    if (!parsed.sub || !parsed.tenantId) {
      return null;
    }
    return {
      sub: parsed.sub,
      tenantId: parsed.tenantId,
      ...(parsed.actingPersonId ? { actingPersonId: parsed.actingPersonId } : {}),
      ...(parsed.grantId ? { grantId: parsed.grantId } : {}),
    };
  } catch {
    return null;
  }
}
