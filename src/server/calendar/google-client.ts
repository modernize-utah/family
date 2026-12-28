import { googleCalendarCallbackUrl } from "@/server/calendar/google-oauth";
import type {
  GoogleCalendarListEntry,
  GoogleEvent,
  GoogleEventList,
  GoogleTokenSet,
  GoogleUserInfo,
  GoogleWatchChannel,
} from "@/server/calendar/types";

export class GoogleCalendarGoneError extends Error {
  constructor() {
    super("Google Calendar sync token expired");
    this.name = "GoogleCalendarGoneError";
  }
}

export class GoogleCalendarAuthError extends Error {
  constructor(message = "Google Calendar authorization failed") {
    super(message);
    this.name = "GoogleCalendarAuthError";
  }
}

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  id_token?: string;
  error?: string;
};

async function readJson(response: Response) {
  return (await response.json().catch(() => null)) as Record<string, unknown> | null;
}

function expiresAt(expiresIn: unknown): Date | null {
  return typeof expiresIn === "number" ? new Date(Date.now() + expiresIn * 1000) : null;
}

export async function exchangeGoogleCode(code: string, verifier: string): Promise<GoogleTokenSet> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new GoogleCalendarAuthError("Google Calendar is not configured");
  }
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: googleCalendarCallbackUrl(),
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
  });
  const body = (await readJson(response)) as TokenResponse | null;
  if (!response.ok || !body?.access_token) {
    throw new GoogleCalendarAuthError("Google Calendar could not finish connecting");
  }
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? null,
    expiresAt: expiresAt(body.expires_in),
    scopes: body.scope ?? "",
    idToken: body.id_token ?? null,
  };
}

export async function refreshGoogleToken(refreshToken: string): Promise<GoogleTokenSet> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new GoogleCalendarAuthError("Google Calendar is not configured");
  }
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });
  const body = (await readJson(response)) as TokenResponse | null;
  if (!response.ok || !body?.access_token) {
    throw new GoogleCalendarAuthError("Google Calendar needs to be reconnected");
  }
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? refreshToken,
    expiresAt: expiresAt(body.expires_in),
    scopes: body.scope ?? "",
    idToken: body.id_token ?? null,
  };
}

export async function revokeGoogleToken(token: string): Promise<void> {
  await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token }),
  }).catch(() => undefined);
}

export async function fetchGoogleUserInfo(accessToken: string): Promise<GoogleUserInfo> {
  const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
  });
  const body = await readJson(response);
  if (!response.ok || typeof body?.sub !== "string" || typeof body.email !== "string") {
    throw new GoogleCalendarAuthError("Google account details could not be read");
  }
  return { sub: body.sub, email: body.email };
}

async function googleGet(accessToken: string, url: string): Promise<Response> {
  return fetch(url, {
    headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
  });
}

export async function listGoogleCalendars(accessToken: string): Promise<GoogleCalendarListEntry[]> {
  const items: GoogleCalendarListEntry[] = [];
  let pageToken = "";
  do {
    const url = new URL("https://www.googleapis.com/calendar/v3/users/me/calendarList");
    url.searchParams.set("maxResults", "250");
    if (pageToken) {
      url.searchParams.set("pageToken", pageToken);
    }
    const response = await googleGet(accessToken, url.toString());
    const body = await readJson(response);
    if (response.status === 401 || response.status === 403) {
      throw new GoogleCalendarAuthError("Google Calendar needs to be reconnected");
    }
    if (!response.ok) {
      throw new Error("Google calendars could not be listed");
    }
    const entries = Array.isArray(body?.items) ? body.items : [];
    for (const entry of entries) {
      if (!entry || typeof entry !== "object") {
        continue;
      }
      const row = entry as Record<string, unknown>;
      if (typeof row.id !== "string") {
        continue;
      }
      const accessRole = typeof row.accessRole === "string" ? row.accessRole : "reader";
      items.push({
        id: row.id,
        summary: typeof row.summary === "string" ? row.summary : row.id,
        timeZone: typeof row.timeZone === "string" ? row.timeZone : "UTC",
        primary: row.primary === true,
        accessRole,
      });
    }
    pageToken = typeof body?.nextPageToken === "string" ? body.nextPageToken : "";
  } while (pageToken);
  return items;
}

export function calendarWritable(accessRole: string): boolean {
  return accessRole === "owner" || accessRole === "writer";
}

export async function listGoogleEvents(
  accessToken: string,
  calendarId: string,
  input: { syncToken?: string | null; pageToken?: string | null },
): Promise<GoogleEventList> {
  const url = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`);
  url.searchParams.set("maxResults", "250");
  url.searchParams.set("singleEvents", "true");
  url.searchParams.set("showDeleted", "true");
  if (input.syncToken) {
    url.searchParams.set("syncToken", input.syncToken);
  }
  if (input.pageToken) {
    url.searchParams.set("pageToken", input.pageToken);
  }
  const response = await googleGet(accessToken, url.toString());
  if (response.status === 410) {
    throw new GoogleCalendarGoneError();
  }
  const body = await readJson(response);
  if (response.status === 401 || response.status === 403) {
    throw new GoogleCalendarAuthError("Google Calendar needs to be reconnected");
  }
  if (!response.ok) {
    throw new Error("Google Calendar events could not be listed");
  }
  return {
    items: Array.isArray(body?.items) ? (body.items as GoogleEvent[]) : [],
    nextPageToken: typeof body?.nextPageToken === "string" ? body.nextPageToken : undefined,
    nextSyncToken: typeof body?.nextSyncToken === "string" ? body.nextSyncToken : undefined,
  };
}

export async function insertGoogleEvent(
  accessToken: string,
  calendarId: string,
  body: Record<string, unknown>,
): Promise<GoogleEvent> {
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    },
  );
  const payload = (await readJson(response)) as GoogleEvent | null;
  if (response.status === 401 || response.status === 403) {
    throw new GoogleCalendarAuthError("Google Calendar needs to be reconnected");
  }
  if (!response.ok || !payload?.id) {
    throw new Error("Google Calendar could not create that event");
  }
  return payload;
}

export async function patchGoogleEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  body: Record<string, unknown>,
  etag?: string,
): Promise<GoogleEvent> {
  const headers: Record<string, string> = {
    authorization: `Bearer ${accessToken}`,
    accept: "application/json",
    "content-type": "application/json",
  };
  if (etag) {
    headers["If-Match"] = etag;
  }
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    {
      method: "PATCH",
      headers,
      body: JSON.stringify(body),
    },
  );
  const payload = (await readJson(response)) as GoogleEvent | null;
  if (response.status === 401 || response.status === 403) {
    throw new GoogleCalendarAuthError("Google Calendar needs to be reconnected");
  }
  if (!response.ok || !payload?.id) {
    throw new Error("Google Calendar could not update that event");
  }
  return payload;
}

export async function deleteGoogleEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  etag?: string,
): Promise<void> {
  const headers: Record<string, string> = {
    authorization: `Bearer ${accessToken}`,
    accept: "application/json",
  };
  if (etag) {
    headers["If-Match"] = etag;
  }
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    { method: "DELETE", headers },
  );
  if (response.status === 404 || response.status === 410) {
    return;
  }
  if (response.status === 401 || response.status === 403) {
    throw new GoogleCalendarAuthError("Google Calendar needs to be reconnected");
  }
  if (!response.ok) {
    throw new Error("Google Calendar could not delete that event");
  }
}

export async function watchGoogleEvents(
  accessToken: string,
  calendarId: string,
  input: { channelId: string; address: string; token: string },
): Promise<GoogleWatchChannel> {
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/watch`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        id: input.channelId,
        type: "web_hook",
        address: input.address,
        token: input.token,
      }),
    },
  );
  const body = await readJson(response);
  if (!response.ok || typeof body?.id !== "string" || typeof body.resourceId !== "string") {
    throw new Error("Google Calendar watch could not be started");
  }
  return {
    id: body.id,
    resourceId: body.resourceId,
    expiration: typeof body.expiration === "string" ? body.expiration : null,
  };
}

export async function stopGoogleChannel(
  accessToken: string,
  input: { channelId: string; resourceId: string },
): Promise<void> {
  await fetch("https://www.googleapis.com/calendar/v3/channels/stop", {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: "application/json",
      "content-type": "application/json",
    },
    body: JSON.stringify({ id: input.channelId, resourceId: input.resourceId }),
  }).catch(() => undefined);
}
