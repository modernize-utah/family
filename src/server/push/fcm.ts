import { createSign } from "node:crypto";

type ServiceAccount = { project_id: string; client_email: string; private_key: string };

const TOKEN_URL = "https://oauth2.googleapis.com/token";

/** Reads the Firebase service account JSON from FIREBASE_SERVICE_ACCOUNT. */
export function fcmConfig(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<ServiceAccount>;
    return parsed.project_id && parsed.client_email && parsed.private_key ? (parsed as ServiceAccount) : null;
  } catch {
    return null;
  }
}

let cached: { email: string; token: string; expiresAt: number } | null = null;

async function accessToken(account: ServiceAccount): Promise<string> {
  if (cached?.email === account.client_email && cached.expiresAt > Date.now() + 60_000) {
    return cached.token;
  }
  const iat = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: TOKEN_URL,
    iat,
    exp: iat + 3600,
  })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(account.private_key, "base64url");
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`FCM auth failed with status ${response.status}`);
  }
  const body = (await response.json()) as { access_token: string; expires_in: number };
  cached = { email: account.client_email, token: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
  return body.access_token;
}

export type FcmResult = "sent" | "expired" | { status: number };

export async function sendFcm(
  account: ServiceAccount,
  token: string,
  notification: { title: string; body: string; url: string; tag: string },
): Promise<FcmResult> {
  const { title, body, url, tag } = notification;
  const response = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`, {
    method: "POST",
    headers: { authorization: `Bearer ${await accessToken(account)}`, "content-type": "application/json" },
    body: JSON.stringify({
      message: {
        token,
        notification: { title, body },
        data: { url, tag },
        android: { priority: "HIGH", ttl: "86400s", notification: { tag } },
        apns: {
          headers: { "apns-collapse-id": Buffer.from(tag).subarray(0, 64).toString() },
          payload: { aps: { sound: "default" } },
        },
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (response.ok) {
    return "sent";
  }
  if (response.status === 401) {
    cached = null;
  }
  const error = (await response.json().catch(() => null)) as { error?: { details?: { errorCode?: string }[] } } | null;
  // A bare 404 can also mean a wrong project, so only drop tokens FCM calls unregistered.
  return error?.error?.details?.some((detail) => detail.errorCode === "UNREGISTERED") ? "expired" : { status: response.status };
}
