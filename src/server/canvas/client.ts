import { canvasApiUrl, canvasOrigin } from "@/server/canvas/host";
import type { CanvasCourse, CanvasPlannerRemoteItem, CanvasUserProfile } from "@/server/canvas/types";
import { canvasCallbackUrl } from "@/server/canvas/oauth";
import { ForbiddenError, ValidationError } from "@/server/tenancy/errors";

export class CanvasAuthError extends Error {
  constructor(message = "Canvas needs to be reconnected") {
    super(message);
    this.name = "CanvasAuthError";
  }
}

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  user?: { id?: number | string; name?: string };
};

async function canvasFetch(url: string, init: RequestInit): Promise<Response> {
  const response = await fetch(url, { ...init, redirect: "manual" });
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location");
    if (location) {
      const next = new URL(location, url);
      if (next.host !== new URL(url).host) {
        throw new ValidationError("Canvas redirected to a different host");
      }
    }
    throw new ValidationError("Canvas redirected the request");
  }
  return response;
}

function nextLink(header: string | null): string | null {
  if (!header) {
    return null;
  }
  for (const part of header.split(",")) {
    const match = part.match(/<([^>]+)>;\s*rel="next"/);
    if (match?.[1]) {
      return match[1];
    }
  }
  return null;
}

async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

export async function exchangeCanvasCode(input: {
  host: string;
  clientId: string;
  clientSecret: string;
  code: string;
}): Promise<{ accessToken: string; refreshToken: string; expiresAt: Date | null; user: CanvasUserProfile | null }> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: input.clientId,
    client_secret: input.clientSecret,
    redirect_uri: canvasCallbackUrl(),
    code: input.code,
  });
  const response = await canvasFetch(`${canvasOrigin(input.host)}/login/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) {
    throw new ValidationError("Canvas did not return an access token");
  }
  const payload = await readJson<TokenResponse>(response);
  if (!payload.access_token || !payload.refresh_token) {
    throw new ValidationError("Canvas did not return a refresh token. Reconnect and try again.");
  }
  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token,
    expiresAt: payload.expires_in ? new Date(Date.now() + payload.expires_in * 1000) : null,
    user: payload.user?.id
      ? { id: String(payload.user.id), name: payload.user.name ?? "" }
      : null,
  };
}

export async function refreshCanvasToken(input: {
  host: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<{ accessToken: string; expiresAt: Date | null }> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: input.clientId,
    client_secret: input.clientSecret,
    refresh_token: input.refreshToken,
  });
  const response = await canvasFetch(`${canvasOrigin(input.host)}/login/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) {
    throw new CanvasAuthError();
  }
  const payload = await readJson<TokenResponse>(response);
  if (!payload.access_token) {
    throw new CanvasAuthError();
  }
  return {
    accessToken: payload.access_token,
    expiresAt: payload.expires_in ? new Date(Date.now() + payload.expires_in * 1000) : null,
  };
}

export async function revokeCanvasToken(host: string, accessToken: string): Promise<void> {
  await canvasFetch(`${canvasOrigin(host)}/login/oauth2/token`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${accessToken}` },
  }).catch(() => undefined);
}

async function canvasGet<T>(host: string, accessToken: string, path: string): Promise<{ data: T; next: string | null }> {
  const response = await canvasFetch(canvasApiUrl(host, path), {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (response.status === 401) {
    throw new CanvasAuthError();
  }
  if (!response.ok) {
    throw new ForbiddenError("Canvas could not be reached");
  }
  return { data: await readJson<T>(response), next: nextLink(response.headers.get("link")) };
}

async function canvasGetAll<T>(host: string, accessToken: string, path: string): Promise<T[]> {
  const items: T[] = [];
  let next: string | null = canvasApiUrl(host, path);
  while (next) {
    const current: string = next;
    const url = new URL(current);
    if (url.host !== host) {
      throw new ValidationError("Canvas redirected to a different host");
    }
    const response = await canvasFetch(current, {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    if (response.status === 401) {
      throw new CanvasAuthError();
    }
    if (!response.ok) {
      throw new ForbiddenError("Canvas could not be reached");
    }
    const page = await readJson<T[]>(response);
    items.push(...page);
    next = nextLink(response.headers.get("link"));
  }
  return items;
}

export async function fetchCanvasSelf(host: string, accessToken: string): Promise<CanvasUserProfile> {
  const { data } = await canvasGet<{ id?: number | string; name?: string }>(host, accessToken, "/api/v1/users/self");
  if (!data.id) {
    throw new ValidationError("Canvas did not return the current user");
  }
  return { id: String(data.id), name: data.name ?? "" };
}

export async function listCanvasCourses(host: string, accessToken: string): Promise<CanvasCourse[]> {
  const rows = await canvasGetAll<{ id?: number | string; name?: string }>(
    host,
    accessToken,
    "/api/v1/courses?per_page=50",
  );
  return rows
    .filter((row) => row.id)
    .map((row) => ({ id: String(row.id), name: row.name ?? "" }));
}

export async function listCanvasPlannerItems(
  host: string,
  accessToken: string,
  startDate: string,
  endDate: string,
): Promise<CanvasPlannerRemoteItem[]> {
  const params = new URLSearchParams({
    start_date: startDate,
    end_date: endDate,
    per_page: "50",
  });
  return canvasGetAll<CanvasPlannerRemoteItem>(host, accessToken, `/api/v1/planner/items?${params.toString()}`);
}

export async function fetchCanvasFeed(url: string, expectedHost: string): Promise<string> {
  const response = await canvasFetch(url, { headers: { accept: "text/calendar" } });
  if (!response.ok) {
    throw new ValidationError("The Canvas calendar feed could not be loaded");
  }
  const finalHost = new URL(url).hostname.toLowerCase();
  if (finalHost !== expectedHost) {
    throw new ValidationError("The calendar URL must be from the same Canvas school");
  }
  return response.text();
}
