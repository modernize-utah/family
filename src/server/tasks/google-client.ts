import { googleTasksCallbackUrl } from "@/server/tasks/google-oauth";
import type {
  GoogleTaskEntry,
  GoogleTaskListEntry,
  GoogleTokenSet,
  GoogleUserInfo,
} from "@/server/tasks/types";

export class GoogleTasksAuthError extends Error {
  constructor(message = "Google Tasks authorization failed") {
    super(message);
    this.name = "GoogleTasksAuthError";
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

export async function exchangeGoogleTasksCode(code: string, verifier: string): Promise<GoogleTokenSet> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new GoogleTasksAuthError("Google Tasks is not configured");
  }
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: googleTasksCallbackUrl(),
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
  });
  const body = (await readJson(response)) as TokenResponse | null;
  if (!response.ok || !body?.access_token) {
    throw new GoogleTasksAuthError("Google Tasks could not finish connecting");
  }
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? null,
    expiresAt: expiresAt(body.expires_in),
    scopes: body.scope ?? "",
    idToken: body.id_token ?? null,
  };
}

export async function refreshGoogleTasksToken(refreshToken: string): Promise<GoogleTokenSet> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new GoogleTasksAuthError("Google Tasks is not configured");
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
    throw new GoogleTasksAuthError("Google Tasks needs to be reconnected");
  }
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? refreshToken,
    expiresAt: expiresAt(body.expires_in),
    scopes: body.scope ?? "",
    idToken: body.id_token ?? null,
  };
}

export async function revokeGoogleTasksToken(token: string): Promise<void> {
  await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token }),
  }).catch(() => undefined);
}

export async function fetchGoogleTasksUserInfo(accessToken: string): Promise<GoogleUserInfo> {
  const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
  });
  const body = await readJson(response);
  if (!response.ok || typeof body?.sub !== "string" || typeof body.email !== "string") {
    throw new GoogleTasksAuthError("Google account details could not be read");
  }
  return { sub: body.sub, email: body.email };
}

async function googleGet(accessToken: string, url: string): Promise<Response> {
  return fetch(url, {
    headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
  });
}

function throwIfAuth(response: Response) {
  if (response.status === 401 || response.status === 403) {
    throw new GoogleTasksAuthError("Google Tasks needs to be reconnected");
  }
}

export async function listGoogleTaskLists(accessToken: string): Promise<GoogleTaskListEntry[]> {
  const items: GoogleTaskListEntry[] = [];
  let pageToken = "";
  do {
    const url = new URL("https://tasks.googleapis.com/tasks/v1/users/@me/lists");
    url.searchParams.set("maxResults", "100");
    if (pageToken) {
      url.searchParams.set("pageToken", pageToken);
    }
    const response = await googleGet(accessToken, url.toString());
    const body = await readJson(response);
    throwIfAuth(response);
    if (!response.ok) {
      throw new Error("Google task lists could not be listed");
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
      items.push({
        id: row.id,
        title: typeof row.title === "string" ? row.title : row.id,
      });
    }
    pageToken = typeof body?.nextPageToken === "string" ? body.nextPageToken : "";
  } while (pageToken);
  return items;
}

export async function insertGoogleTaskList(accessToken: string, title: string): Promise<GoogleTaskListEntry> {
  const response = await fetch("https://tasks.googleapis.com/tasks/v1/users/@me/lists", {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: "application/json",
      "content-type": "application/json",
    },
    body: JSON.stringify({ title }),
  });
  const body = await readJson(response);
  throwIfAuth(response);
  if (!response.ok || typeof body?.id !== "string") {
    throw new Error("Google Tasks could not create that list");
  }
  return { id: body.id, title: typeof body.title === "string" ? body.title : title };
}

export async function patchGoogleTaskList(
  accessToken: string,
  taskListId: string,
  title: string,
): Promise<GoogleTaskListEntry> {
  const response = await fetch(
    `https://tasks.googleapis.com/tasks/v1/users/@me/lists/${encodeURIComponent(taskListId)}`,
    {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify({ title }),
    },
  );
  const body = await readJson(response);
  throwIfAuth(response);
  if (!response.ok || typeof body?.id !== "string") {
    throw new Error("Google Tasks could not update that list");
  }
  return { id: body.id, title: typeof body.title === "string" ? body.title : title };
}

export async function deleteGoogleTaskList(accessToken: string, taskListId: string): Promise<void> {
  const response = await fetch(
    `https://tasks.googleapis.com/tasks/v1/users/@me/lists/${encodeURIComponent(taskListId)}`,
    {
      method: "DELETE",
      headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
    },
  );
  if (response.status === 404 || response.status === 410) {
    return;
  }
  throwIfAuth(response);
  if (!response.ok) {
    throw new Error("Google Tasks could not delete that list");
  }
}

export async function listGoogleTasks(accessToken: string, taskListId: string): Promise<GoogleTaskEntry[]> {
  const items: GoogleTaskEntry[] = [];
  let pageToken = "";
  do {
    const url = new URL(`https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks`);
    url.searchParams.set("maxResults", "100");
    url.searchParams.set("showCompleted", "true");
    url.searchParams.set("showHidden", "true");
    url.searchParams.set("showDeleted", "true");
    if (pageToken) {
      url.searchParams.set("pageToken", pageToken);
    }
    const response = await googleGet(accessToken, url.toString());
    const body = await readJson(response);
    throwIfAuth(response);
    if (!response.ok) {
      throw new Error("Google tasks could not be listed");
    }
    const entries = Array.isArray(body?.items) ? (body.items as GoogleTaskEntry[]) : [];
    items.push(...entries.filter((entry) => entry && typeof entry.id === "string"));
    pageToken = typeof body?.nextPageToken === "string" ? body.nextPageToken : "";
  } while (pageToken);
  return items;
}

export async function insertGoogleTask(
  accessToken: string,
  taskListId: string,
  body: Record<string, unknown>,
): Promise<GoogleTaskEntry> {
  const response = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks`,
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
  const payload = (await readJson(response)) as GoogleTaskEntry | null;
  throwIfAuth(response);
  if (!response.ok || !payload?.id) {
    throw new Error("Google Tasks could not create that task");
  }
  return payload;
}

export async function patchGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string,
  body: Record<string, unknown>,
): Promise<GoogleTaskEntry> {
  const response = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    },
  );
  const payload = (await readJson(response)) as GoogleTaskEntry | null;
  throwIfAuth(response);
  if (!response.ok || !payload?.id) {
    throw new Error("Google Tasks could not update that task");
  }
  return payload;
}

export async function deleteGoogleTask(accessToken: string, taskListId: string, taskId: string): Promise<void> {
  const response = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: "DELETE",
      headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
    },
  );
  if (response.status === 404 || response.status === 410) {
    return;
  }
  throwIfAuth(response);
  if (!response.ok) {
    throw new Error("Google Tasks could not delete that task");
  }
}
