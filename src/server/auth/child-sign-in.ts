import "server-only";
import { isProxying, signedInUserId, type Actor } from "@/server/auth/actor";
import {
  changeMuAuthOwnPassword,
  changeMuAuthUsername,
  checkMuAuthOwnPassword,
} from "@/server/auth/mu-auth-credentials";
import { findPersonForUser, updatePersonSignIn } from "@/server/db/profile-records";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

const SYNTHETIC_CHILD_EMAIL = "@child.accounts.invalid";

function requireSession(actor: Actor) {
  if (actor.method !== "session") {
    throw new ForbiddenError("A browser session is required");
  }
}

function requireOwnChild(actor: Actor) {
  requireSession(actor);
  if (isProxying(actor)) {
    throw new ForbiddenError("Sign in as yourself to change child sign-in");
  }
  const userId = signedInUserId(actor);
  if (!userId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  return userId;
}

export async function readChildSignIn(actor: Actor) {
  const userId = requireOwnChild(actor);
  const person = await findPersonForUser(userId);
  if (!person) {
    throw new NotFoundError("Person not found");
  }
  return { username: person.username };
}

export async function updateChildSignIn(
  actor: Actor,
  input: { username?: string; currentPassword?: string; newPassword?: string },
) {
  const userId = requireOwnChild(actor);
  const person = await findPersonForUser(userId);
  if (!person) {
    throw new NotFoundError("Person not found");
  }
  const currentUsername = person.username?.trim();
  if (!currentUsername) {
    throw new ValidationError("This account does not have a child username");
  }
  const nextUsername = input.username?.trim().toLowerCase();
  const usernameChanged = Boolean(nextUsername && nextUsername !== currentUsername);
  const passwordChanged = Boolean(input.newPassword);
  if (!usernameChanged && !passwordChanged) {
    throw new ValidationError("Enter a new username or a new password");
  }
  if (!input.currentPassword) {
    throw new ValidationError("Current password is required");
  }
  if (passwordChanged && input.newPassword === input.currentPassword) {
    throw new ValidationError("New password must be different from the current password");
  }

  if (usernameChanged && nextUsername) {
    await checkMuAuthOwnPassword(userId, input.currentPassword);
    const changed = await changeMuAuthUsername(userId, nextUsername);
    const email = person.email?.endsWith(SYNTHETIC_CHILD_EMAIL)
      ? `${changed.username}${SYNTHETIC_CHILD_EMAIL}`
      : person.email;
    const updated = await updatePersonSignIn(userId, {
      username: changed.username,
      ...(email !== person.email ? { email } : {}),
    });
    if (passwordChanged) {
      await changeMuAuthOwnPassword(userId, input.currentPassword, input.newPassword ?? "");
    }
    return { username: updated?.username ?? changed.username };
  }

  await changeMuAuthOwnPassword(userId, input.currentPassword, input.newPassword ?? "");
  return { username: currentUsername };
}
