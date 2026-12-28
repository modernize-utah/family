import "server-only";
import { muAuthAccessTokenForUser } from "@/server/auth/mu-auth-child";
import { muAuthIssuer } from "@/server/auth/mu-auth";
import {
  assertMuAuthPassword,
  parseCheckPasswordContract,
} from "@/server/auth/mu-auth-password-contract";
import { PIN_LENGTH } from "@/server/privacy/constants";
import { ForbiddenError, ValidationError } from "@/server/tenancy/errors";

type MuAuthErrorBody = { error?: string; code?: string; status?: boolean; hasPincode?: boolean; userId?: string };

export type MuAuthTarget = {
  username?: string | null;
};

function reauthError() {
  return new ForbiddenError("Sign in with Modernize Utah again before using a password or pincode");
}

async function tokenFor(userId: string) {
  try {
    return await muAuthAccessTokenForUser(userId);
  } catch {
    throw reauthError();
  }
}

async function muAuthFetch(token: string, path: string, init: RequestInit) {
  return fetch(`${muAuthIssuer()}${path}`, {
    ...init,
    headers: {
      accept: "application/json",
      authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
  });
}

async function readBody(response: Response): Promise<MuAuthErrorBody> {
  return ((await response.json().catch(() => null)) as MuAuthErrorBody | null) ?? {};
}

function targetBody(target?: MuAuthTarget) {
  const username = target?.username?.trim();
  return username ? { username } : {};
}

function requirePincode(pincode: string) {
  if (!new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pincode)) {
    throw new ValidationError("Pincode must be 6 digits");
  }
  return pincode;
}

async function handleAuthFailure(response: Response, body: MuAuthErrorBody, fallback: string) {
  if (response.status === 401 && (body.code === "INVALID_PASSWORD" || body.code === "INVALID_PINCODE")) {
    return false;
  }
  if (response.status === 401 || response.status === 403) {
    if (body.code === "PASSWORD_FORBIDDEN" || body.code === "PINCODE_FORBIDDEN") {
      throw new ForbiddenError(body.error || "That account cannot be used here");
    }
    throw reauthError();
  }
  if (!response.ok) {
    throw new ValidationError(body.error || fallback);
  }
  return body.status === true;
}

export async function checkMuAuthPassword(
  actorUserId: string,
  password: string,
  target?: MuAuthTarget,
): Promise<boolean> {
  assertMuAuthPassword(password);
  const token = await tokenFor(actorUserId);
  const contractResponse = await muAuthFetch(token, "/api/auth/check-password", { method: "GET" });
  if (contractResponse.status === 401 || contractResponse.status === 403) {
    throw reauthError();
  }
  if (!contractResponse.ok) {
    const contractBody = await readBody(contractResponse);
    throw new ValidationError(contractBody.error || "Modernize Utah could not load the password-check contract");
  }
  const contract = parseCheckPasswordContract(await contractResponse.json());
  assertMuAuthPassword(password, contract);
  if (target?.username && !("username" in (contract.fields as Record<string, unknown>))) {
    throw new ValidationError("Modernize Utah must be updated before switching with another member's password");
  }
  const response = await muAuthFetch(token, "/api/auth/check-password", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password, ...targetBody(target) }),
  });
  const body = await readBody(response);
  if (response.status === 400 && body.code === "PASSWORD_NOT_SET") {
    throw new ValidationError("This Modernize Utah account does not have a password. Use a pincode.");
  }
  return handleAuthFailure(response, body, "Modernize Utah could not check that password");
}

export async function changeMuAuthPassword(
  actorUserId: string,
  input: { currentPassword: string; newPassword: string },
  target?: MuAuthTarget,
) {
  assertMuAuthPassword(input.currentPassword);
  assertMuAuthPassword(input.newPassword);
  const token = await tokenFor(actorUserId);
  const response = await muAuthFetch(token, "/api/auth/change-password", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...input, ...targetBody(target) }),
  });
  const body = await readBody(response);
  if (response.status === 401 && body.code === "INVALID_PASSWORD") {
    throw new ForbiddenError("Current password is incorrect");
  }
  const ok = await handleAuthFailure(response, body, "Modernize Utah could not change that password");
  if (!ok) {
    throw new ForbiddenError("Current password is incorrect");
  }
  return { status: true as const };
}

export async function muAuthPincodeStatus(actorUserId: string, target?: MuAuthTarget) {
  const token = await tokenFor(actorUserId);
  const response = await muAuthFetch(token, "/api/auth/pincode-status", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(targetBody(target)),
  });
  const body = await readBody(response);
  if (response.status === 401 || response.status === 403) {
    throw reauthError();
  }
  if (!response.ok) {
    throw new ValidationError(body.error || "Modernize Utah could not load pincode status");
  }
  return { hasPincode: Boolean(body.hasPincode) };
}

export async function authenticateMuAuthPincode(actorUserId: string, pincode: string, target?: MuAuthTarget) {
  requirePincode(pincode);
  const token = await tokenFor(actorUserId);
  const response = await muAuthFetch(token, "/api/auth/authenticate-pincode", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ pincode, ...targetBody(target) }),
  });
  const body = await readBody(response);
  if (response.status === 400 && body.code === "PINCODE_NOT_SET") {
    throw new ValidationError("Set a 6-digit pincode in Settings before using a pincode");
  }
  if (response.status === 423 || body.code === "PINCODE_LOCKED") {
    throw new ForbiddenError("Pincode is temporarily locked");
  }
  const ok = await handleAuthFailure(response, body, "Modernize Utah could not check that pincode");
  if (!ok) {
    throw new ForbiddenError("Pincode is incorrect");
  }
}

export async function saveMuAuthPincode(
  actorUserId: string,
  input: { pincode: string; currentPincode?: string },
  target?: MuAuthTarget,
) {
  requirePincode(input.pincode);
  const status = await muAuthPincodeStatus(actorUserId, target);
  if (status.hasPincode) {
    if (!input.currentPincode) {
      throw new ForbiddenError("Current pincode is required");
    }
    await authenticateMuAuthPincode(actorUserId, input.currentPincode, target);
    const token = await tokenFor(actorUserId);
    const response = await muAuthFetch(token, "/api/auth/update-pincode", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pincode: input.pincode, ...targetBody(target) }),
    });
    const body = await readBody(response);
    await handleAuthFailure(response, body, "Modernize Utah could not update that pincode");
    return { hasPincode: true };
  }
  const token = await tokenFor(actorUserId);
  const response = await muAuthFetch(token, "/api/auth/create-pincode", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ pincode: input.pincode, ...targetBody(target) }),
  });
  const body = await readBody(response);
  await handleAuthFailure(response, body, "Modernize Utah could not save that pincode");
  return { hasPincode: true };
}
