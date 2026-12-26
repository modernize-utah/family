import "server-only";
import { muAuthAccessTokenForUser } from "@/server/auth/mu-auth-child";
import { muAuthIssuer } from "@/server/auth/mu-auth";
import {
  assertMuAuthPassword,
  parseCheckPasswordContract,
  type CheckPasswordContract,
} from "@/server/auth/mu-auth-password-contract";
import { ForbiddenError, ValidationError } from "@/server/tenancy/errors";

export { assertMuAuthPassword, MU_AUTH_PASSWORD_MAX, MU_AUTH_PASSWORD_MIN } from "@/server/auth/mu-auth-password-contract";

type MuAuthErrorBody = { error?: string; code?: string; status?: boolean };

function checkPasswordUrl() {
  return `${muAuthIssuer()}/api/auth/check-password`;
}

async function muAuthPasswordFetch(token: string, init: RequestInit) {
  return fetch(checkPasswordUrl(), {
    ...init,
    headers: {
      accept: "application/json",
      authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
  });
}

async function readMuAuthError(response: Response): Promise<MuAuthErrorBody> {
  return ((await response.json().catch(() => null)) as MuAuthErrorBody | null) ?? {};
}

function reauthError() {
  return new ForbiddenError("Sign in with Modernize Utah again before unlocking with a password");
}

async function fetchCheckPasswordContract(token: string): Promise<CheckPasswordContract> {
  const response = await muAuthPasswordFetch(token, { method: "GET" });
  if (response.status === 401 || response.status === 403) {
    throw reauthError();
  }
  if (!response.ok) {
    const body = await readMuAuthError(response);
    throw new ValidationError(body.error || "Modernize Utah could not load the password-check contract");
  }
  return parseCheckPasswordContract(await response.json());
}

export async function checkMuAuthPassword(userId: string, password: string): Promise<boolean> {
  assertMuAuthPassword(password);
  let token: string;
  try {
    token = await muAuthAccessTokenForUser(userId);
  } catch {
    throw reauthError();
  }
  const contract = await fetchCheckPasswordContract(token);
  assertMuAuthPassword(password, contract);
  const response = await muAuthPasswordFetch(token, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  });
  const body = await readMuAuthError(response);
  if (response.status === 401 && body.code === "INVALID_PASSWORD") {
    return false;
  }
  if (response.status === 401 || response.status === 403) {
    throw reauthError();
  }
  if (response.status === 400 && body.code === "PASSWORD_NOT_SET") {
    throw new ValidationError("This Modernize Utah account does not have a password. Unlock with a PIN.");
  }
  if (!response.ok) {
    throw new ValidationError(body.error || "Modernize Utah could not check that password");
  }
  return body.status === true;
}
