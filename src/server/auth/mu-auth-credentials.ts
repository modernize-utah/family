import "server-only";
import { muAuthAccessTokenForUser } from "@/server/auth/mu-auth-child";
import { muAuthIssuer } from "@/server/auth/mu-auth";
import { PIN_LENGTH } from "@/server/privacy/constants";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

type MuAuthErrorBody = { error?: string; code?: string; status?: boolean; hasPincode?: boolean; userId?: string };

export type MuAuthTarget = {
  username?: string | null;
};

export type MuAuthMember = {
  userId?: string | null;
  username?: string | null;
};

export type MuAuthPincodeCheck = {
  tokenUserId: string;
  target?: MuAuthTarget;
};

export function memberHasMuAuthAccount(person: MuAuthMember) {
  return Boolean(person.userId || person.username?.trim());
}

export function muAuthPincodeCheckForMember(actorUserId: string, person: MuAuthMember): MuAuthPincodeCheck | null {
  const username = person.username?.trim();
  if (username) {
    return { tokenUserId: actorUserId, target: { username } };
  }
  if (person.userId) {
    return { tokenUserId: person.userId };
  }
  return null;
}

function reauthError() {
  return new ForbiddenError("Sign in with Modernize Utah again before using a pincode");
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
  if (response.status === 401 && body.code === "INVALID_PINCODE") {
    return false;
  }
  if (response.status === 401 || response.status === 403) {
    if (body.code === "PINCODE_FORBIDDEN") {
      throw new ForbiddenError(body.error || "That account cannot be used here");
    }
    throw reauthError();
  }
  if (!response.ok) {
    throw new ValidationError(body.error || fallback);
  }
  return body.status === true;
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
  if (response.status === 404) {
    throw new NotFoundError(body.error || "Modernize Utah could not load pincode status");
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

function requirePassword(password: string) {
  if (password.length < 12 || password.length > 128) {
    throw new ValidationError("Password must be 12 to 128 characters");
  }
  return password;
}

export async function setMuAuthChildPassword(actorUserId: string, username: string, password: string) {
  const childUsername = username.trim().toLowerCase();
  if (!childUsername) {
    throw new ValidationError("This child needs a Modernize Utah username before a password can be set");
  }
  const next = requirePassword(password);
  const token = await tokenFor(actorUserId);
  const response = await muAuthFetch(token, "/api/auth/set-password", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: next, username: childUsername }),
  });
  const body = await readBody(response);
  if (response.status === 401 || response.status === 403) {
    if (body.code === "PASSWORD_FORBIDDEN") {
      throw new ForbiddenError(body.error || "That account cannot be used here");
    }
    throw new ForbiddenError("Sign in with Modernize Utah again before setting a child password");
  }
  if (!response.ok) {
    throw new ValidationError(body.error || "Modernize Utah could not set that child password");
  }
  return { status: true as const };
}

export async function saveMuAuthPincode(
  actorUserId: string,
  input: { pincode: string; currentPincode?: string },
  target?: MuAuthTarget,
) {
  requirePincode(input.pincode);
  let hasPincode: boolean | undefined;
  try {
    hasPincode = (await muAuthPincodeStatus(actorUserId, target)).hasPincode;
  } catch (error) {
    if (!(error instanceof NotFoundError)) {
      throw error;
    }
  }
  if (hasPincode === true || (hasPincode === undefined && Boolean(input.currentPincode))) {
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
