import { z } from "zod";
import { runOutsideActingContext } from "@/server/auth/acting-context";
import { signedInUserId, type Actor } from "@/server/auth/actor";
import { isUniqueConflict } from "@/server/db/map";
import { findPersonForUser } from "@/server/db/profile-records";
import {
  deleteUserPushSubscription,
  findActiveSessionId,
  findSessionPushSubscription,
  savePushSubscription,
} from "@/server/db/push-records";
import { pushConfig, sendPush } from "@/server/push/dispatch";
import { isAllowedPushEndpoint } from "@/server/push/endpoint";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

const endpointSchema = z.string().refine(isAllowedPushEndpoint);
const keySchema = (bytes: number) =>
  z
    .string()
    .max(128)
    .regex(/^[A-Za-z0-9_-]+={0,2}$/)
    .refine((value) => Buffer.from(value, "base64url").length === bytes);

const subscriptionSchema = z.object({
  endpoint: endpointSchema,
  keys: z.object({ p256dh: keySchema(65), auth: keySchema(16) }),
});

const deviceSchema = z.object({ endpoint: endpointSchema });

/** Devices always belong to the person who signed in, even while switched into another member. */
function owner(actor: Actor): string {
  const userId = signedInUserId(actor);
  if (actor.method !== "session" || !userId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  return userId;
}

async function requireSessionId(userId: string, sessionToken: string | null): Promise<string> {
  const sessionId = sessionToken ? await findActiveSessionId(sessionToken, userId) : null;
  if (!sessionId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  return sessionId;
}

function parseEndpoint(body: unknown): string {
  const parsed = deviceSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError("This browser's notification service is not supported");
  }
  return parsed.data.endpoint;
}

export function pushStatus(actor: Actor): { publicKey: string | null; userId: string } {
  return { publicKey: pushConfig()?.publicKey ?? null, userId: owner(actor) };
}

export async function registerPushDevice(actor: Actor, sessionToken: string | null, body: unknown): Promise<void> {
  const userId = owner(actor);
  if (!pushConfig()) {
    throw new NotFoundError("Notifications are not available");
  }
  const parsed = subscriptionSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError("This browser's notification service is not supported");
  }
  const sessionId = await requireSessionId(userId, sessionToken);
  const person = await runOutsideActingContext(() => findPersonForUser(userId));
  if (!person) {
    throw new NotFoundError("Person not found");
  }
  const record = { personId: person.id, userId, sessionId, endpoint: parsed.data.endpoint, ...parsed.data.keys };
  try {
    await savePushSubscription(record);
  } catch (error) {
    if (isUniqueConflict(error)) {
      throw new ConflictError("Notifications are already being set up. Try again.");
    }
    throw error;
  }
}

export async function removePushDevice(actor: Actor, body: unknown): Promise<void> {
  await deleteUserPushSubscription(owner(actor), parseEndpoint(body));
}

export async function sendTestPush(actor: Actor, sessionToken: string | null, body: unknown): Promise<boolean> {
  const userId = owner(actor);
  const endpoint = parseEndpoint(body);
  const subscription = await findSessionPushSubscription(await requireSessionId(userId, sessionToken), endpoint);
  if (!subscription) {
    throw new NotFoundError("Notifications are off on this device");
  }
  return sendPush(subscription, {
    title: "Notifications are on",
    body: "You'll get messages, alerts, and requests on this device.",
    url: "/settings/notifications",
    tag: "test",
  });
}
