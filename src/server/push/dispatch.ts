import "server-only";
import { metric } from "@vercel/functions";
import { after } from "next/server";
import webpush from "web-push";
import { runOutsideActingContext } from "@/server/auth/acting-context";
import {
  deletePushSubscription,
  listActivePushSubscriptions,
  type PushSubscriptionRecord,
} from "@/server/db/push-records";
import { deleteMobilePushDevice, listActiveMobilePushDevices, type MobilePushDevice } from "@/server/db/mobile-push-records";
import { isAllowedPushEndpoint } from "@/server/push/endpoint";
import { fcmConfig, sendFcm } from "@/server/push/fcm";

export type PushNotification = {
  title: string;
  body: string;
  url: string;
  tag: string;
  /** Skip the notification when this exact page is open and focused. */
  skipWhenOpen?: boolean;
};

type PushConfig = { publicKey: string; privateKey: string; subject: string };

export function pushConfig(): PushConfig | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim();
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

export function pushConfigured(): boolean {
  return pushConfig() !== null || fcmConfig() !== null;
}

export function clip(value: string, max: number): string {
  const chars = Array.from(value.replace(/\s+/g, " ").trim());
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : chars.join("");
}

function logFailure(detail: string) {
  console.error("Push delivery failed", detail);
}

export async function sendPush(subscription: PushSubscriptionRecord, notification: PushNotification): Promise<boolean> {
  const config = pushConfig();
  if (!config || !isAllowedPushEndpoint(subscription.endpoint)) {
    return false;
  }
  const payload = JSON.stringify({
    ...notification,
    title: clip(notification.title, 80),
    body: clip(notification.body, 160),
  });
  try {
    await webpush.sendNotification(
      { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
      payload,
      { vapidDetails: config, TTL: 60 * 60 * 24, urgency: "high", timeout: 10_000 },
    );
    metric("push.sent", 1, { outcome: "success" });
    return true;
  } catch (error) {
    const status = (error as { statusCode?: number } | null)?.statusCode;
    if (status === 404 || status === 410) {
      metric("push.sent", 1, { outcome: "expired" });
      await deletePushSubscription(subscription.id).catch(() => logFailure("could not remove expired subscription"));
      return false;
    }
    metric("push.sent", 1, { outcome: "error" });
    // Endpoints are capabilities, so only the status is logged.
    logFailure(status ? `status ${status}` : "request error");
    return false;
  }
}

export async function sendMobilePush(device: MobilePushDevice, notification: PushNotification): Promise<boolean> {
  const account = fcmConfig();
  if (!account) {
    return false;
  }
  try {
    const result = await sendFcm(account, device.token, {
      ...notification,
      title: clip(notification.title, 80),
      body: clip(notification.body, 160),
    });
    if (result === "sent") {
      metric("push.sent", 1, { outcome: "success" });
      return true;
    }
    if (result === "expired") {
      metric("push.sent", 1, { outcome: "expired" });
      await deleteMobilePushDevice(device.id).catch(() => logFailure("could not remove expired device"));
      return false;
    }
    metric("push.sent", 1, { outcome: "error" });
    logFailure(`fcm status ${result.status}`);
  } catch {
    metric("push.sent", 1, { outcome: "error" });
    logFailure("fcm request error");
  }
  return false;
}

type Device = { personId: string; userId: string; send: (notification: PushNotification) => Promise<boolean> };

/** Sends to every active device of these people. `build` may tailor or skip each recipient. */
export async function pushToPeople(
  personIds: string[],
  build: (recipient: { personId: string; userId: string }) => Promise<PushNotification | null> | PushNotification | null,
): Promise<void> {
  const ids = [...new Set(personIds)];
  const [subscriptions, mobile] = await Promise.all([
    listActivePushSubscriptions(ids),
    fcmConfig() ? listActiveMobilePushDevices(ids) : [],
  ]);
  const all: Device[] = [
    ...subscriptions.map((item) => ({ ...item, send: (n: PushNotification) => sendPush(item, n) })),
    ...mobile.map((item) => ({ ...item, send: (n: PushNotification) => sendMobilePush(item, n) })),
  ];
  const byPerson = new Map<string, Device[]>();
  for (const device of all) {
    byPerson.set(device.personId, [...(byPerson.get(device.personId) ?? []), device]);
  }
  const results = await Promise.allSettled(
    [...byPerson.values()].map(async (devices) => {
      const notification = await build({ personId: devices[0].personId, userId: devices[0].userId });
      if (notification) {
        await Promise.all(devices.map((device) => device.send(notification)));
      }
    }),
  );
  for (const result of results) {
    if (result.status === "rejected") {
      logFailure(result.reason instanceof Error ? result.reason.name : "unknown error");
    }
  }
}

/** Runs delivery after the response. It never throws into the caller. */
export function schedulePush(work: () => Promise<void>): void {
  if (!pushConfigured()) {
    return;
  }
  const run = () =>
    runOutsideActingContext(async () => {
      try {
        await work();
      } catch (error) {
        logFailure(error instanceof Error ? error.name : "unknown error");
      }
    });
  try {
    after(run);
  } catch {
    // Outside a request there is no response to wait for.
    void run();
  }
}
