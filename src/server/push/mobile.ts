import { z } from "zod";
import { apiError } from "@/server/api/errors";
import { runOutsideActingContext } from "@/server/auth/acting-context";
import { signedInUserId } from "@/server/auth/actor";
import { isUniqueConflict } from "@/server/db/map";
import {
  deleteOwnerMobilePushDevice,
  findMobilePushDevice,
  saveMobilePushDevice,
  type MobilePushOwner,
} from "@/server/db/mobile-push-records";
import { findPersonForUser } from "@/server/db/profile-records";
import { findActiveSessionId } from "@/server/db/push-records";
import { authenticateMobile, presentsCredential } from "@/server/mobile/auth";
import { sendMobilePush } from "@/server/push/dispatch";
import { fcmConfig } from "@/server/push/fcm";
import { withPushSession } from "@/server/push/route";
import { ConflictError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

type Caller = { userId: string; owner: MobilePushOwner };
type Handler = (caller: Caller) => Promise<Response>;

const deviceSchema = z.object({
  token: z.string().min(20).max(4096).regex(/^[A-Za-z0-9_:.-]+$/),
  platform: z.enum(["ios", "android"]),
});

const fail = (error: string, status: number) => Response.json({ error }, { status });
const done = () => new Response(null, { status: 204 });

/** Accepts the Expo app's token or the wrapper's web session. */
export async function withMobilePush(request: Request, run: Handler): Promise<Response> {
  if (!presentsCredential(request.headers)) {
    return withPushSession(request, async (actor, sessionToken) => {
      const userId = signedInUserId(actor);
      const sessionId = userId && sessionToken ? await findActiveSessionId(sessionToken, userId) : null;
      return userId && sessionId ? run({ userId, owner: { sessionId, mobileSessionId: null } }) : fail("forbidden", 403);
    });
  }
  const actor = await authenticateMobile(request);
  if (!actor?.userId || !actor.mobileSessionId) {
    return fail("unauthorized", 401);
  }
  try {
    return await run({ userId: actor.userId, owner: { sessionId: null, mobileSessionId: actor.mobileSessionId } });
  } catch (error) {
    const mapped = apiError(error);
    if (mapped) {
      return Response.json(mapped.body, { status: mapped.status });
    }
    console.error("Mobile push route failed", error instanceof Error ? error.name : "unknown error");
    return fail("Something went wrong", 500);
  }
}

export async function mobilePushStatus({ userId, owner }: Caller) {
  const available = fcmConfig() !== null;
  const enabled = available && (await findMobilePushDevice(owner)) !== null;
  return Response.json({ available, enabled, userId }, { headers: { "Cache-Control": "no-store" } });
}

export async function registerMobilePush({ userId, owner }: Caller, body: unknown) {
  if (!fcmConfig()) {
    throw new NotFoundError("Notifications are not available");
  }
  const parsed = deviceSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError("This device could not be registered");
  }
  const person = await runOutsideActingContext(() => findPersonForUser(userId));
  if (!person) {
    throw new NotFoundError("Person not found");
  }
  try {
    await saveMobilePushDevice({ ...parsed.data, ...owner, personId: person.id, userId });
  } catch (error) {
    if (isUniqueConflict(error)) {
      throw new ConflictError("Notifications are already being set up. Try again.");
    }
    throw error;
  }
  return done();
}

export async function removeMobilePush({ owner }: Caller) {
  await deleteOwnerMobilePushDevice(owner);
  return done();
}

export async function testMobilePush({ owner }: Caller) {
  const device = await findMobilePushDevice(owner);
  if (!device) {
    throw new NotFoundError("Notifications are off on this device");
  }
  const sent = await sendMobilePush(device, {
    title: "Notifications are on",
    body: "You'll get messages, alerts, and requests on this device.",
    url: "/settings/notifications",
    tag: "test",
  });
  return sent ? done() : fail("The test notification could not be sent", 502);
}
