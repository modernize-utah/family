import { resolveAgentAccess } from "@/server/ai/access";
import { isProxying, type Actor } from "@/server/auth/actor";

/** Decides whether the signed-in person may connect an outside agent. */
export async function consentEligibility(actor: Actor) {
  if (isProxying(actor)) {
    return { ok: false as const, reason: "Switch back to your own account before connecting an agent." };
  }
  const access = await resolveAgentAccess(actor);
  if (!access || !actor.userId) {
    return { ok: false as const, reason: "Finish setting up your profile before connecting an agent." };
  }
  if (!access.chatEnabled) {
    return { ok: false as const, reason: "A parent has turned off AI helpers for your account." };
  }
  return { ok: true as const, userId: actor.userId, access };
}
