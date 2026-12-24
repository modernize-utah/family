import "server-only";
import { muAuthIssuer, muAuthProviderId } from "@/server/auth/mu-auth";
import {
  assertCreateChildInput,
  type CreateChildContract,
  type CreateChildOnMuAuthInput,
  type CreatedMuAuthChild,
} from "@/server/auth/mu-auth-child-contract";
import { getPrisma } from "@/server/db/client";
import { ConflictError, ForbiddenError, ValidationError } from "@/server/tenancy/errors";

export type { CreateChildContract, CreateChildOnMuAuthInput, CreatedMuAuthChild };

type StoredMuAuthAccount = {
  id: string;
  access_token: string | null;
  refresh_token: string | null;
  expires_at: number | null;
};

function createChildUrl() {
  return `${muAuthIssuer()}/api/auth/create-child`;
}

async function readError(response: Response) {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error || "Modernize Utah could not create that child account";
}

async function refreshMuAuthAccount(account: StoredMuAuthAccount): Promise<string> {
  if (!account.refresh_token || !process.env.MU_AUTH_CLIENT_ID || !process.env.MU_AUTH_SECRET) {
    throw new ForbiddenError("Sign in with Modernize Utah again before creating a child account");
  }
  const response = await fetch(`${muAuthIssuer()}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: account.refresh_token,
      client_id: process.env.MU_AUTH_CLIENT_ID,
      client_secret: process.env.MU_AUTH_SECRET,
    }),
  });
  const body = (await response.json().catch(() => null)) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  } | null;
  if (!response.ok || !body?.access_token) {
    throw new ForbiddenError("Sign in with Modernize Utah again before creating a child account");
  }
  await getPrisma().account.update({
    where: { id: account.id },
    data: {
      access_token: body.access_token,
      refresh_token: body.refresh_token ?? account.refresh_token,
      expires_at: body.expires_in ? Math.floor(Date.now() / 1000) + body.expires_in : account.expires_at,
    },
  });
  return body.access_token;
}

export async function muAuthAccessTokenForUser(userId: string): Promise<string> {
  const account = await getPrisma().account.findFirst({
    where: { userId, provider: muAuthProviderId },
    select: { id: true, access_token: true, refresh_token: true, expires_at: true },
  });
  if (!account?.access_token) {
    throw new ForbiddenError("Sign in with Modernize Utah again before creating a child account");
  }
  const expiresSoon = Boolean(account.expires_at && account.expires_at * 1000 <= Date.now() + 30_000);
  if (expiresSoon) {
    return refreshMuAuthAccount(account);
  }
  return account.access_token;
}

export async function parentEmailForUser(userId: string): Promise<string> {
  const user = await getPrisma().user.findFirst({
    where: { id: userId },
    select: { email: true },
  });
  const email = user?.email?.trim().toLowerCase() ?? "";
  if (!email) {
    throw new ValidationError("Your Modernize Utah account needs an email before you can create a child account");
  }
  return email;
}

async function muAuthParentFetch(userId: string, init: RequestInit) {
  const token = await muAuthAccessTokenForUser(userId);
  return fetch(createChildUrl(), {
    ...init,
    headers: {
      accept: "application/json",
      authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
  });
}

export async function fetchCreateChildContract(userId: string): Promise<CreateChildContract> {
  const response = await muAuthParentFetch(userId, { method: "GET" });
  if (response.status === 401) {
    throw new ForbiddenError("Sign in with Modernize Utah again before creating a child account");
  }
  if (!response.ok) {
    throw new ValidationError(await readError(response));
  }
  return (await response.json()) as CreateChildContract;
}

export async function createChildOnMuAuth(
  userId: string,
  input: CreateChildOnMuAuthInput,
): Promise<CreatedMuAuthChild> {
  const contract = await fetchCreateChildContract(userId);
  if (contract.method !== "POST") {
    throw new ValidationError("Modernize Utah returned an unexpected create-child contract");
  }
  assertCreateChildInput(contract, input);
  const response = await muAuthParentFetch(userId, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  if (response.status === 401) {
    throw new ForbiddenError("Sign in with Modernize Utah again before creating a child account");
  }
  if (response.status === 409) {
    throw new ConflictError(await readError(response));
  }
  if (!response.ok) {
    throw new ValidationError(await readError(response));
  }
  const body = (await response.json()) as { child?: CreatedMuAuthChild };
  if (!body.child?.id || !body.child.username) {
    throw new ValidationError("Modernize Utah did not return the child account");
  }
  return body.child;
}
