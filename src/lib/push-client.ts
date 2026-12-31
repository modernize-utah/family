import { api } from "@/lib/api";
import { inNativeShell, shellPush } from "@/lib/native-shell";

export type PushStatus = "loading" | "unavailable" | "unsupported" | "browser" | "blocked" | "off" | "on" | "error";

export type PushState = {
  status: PushStatus;
  busy: boolean;
  error: string | null;
  promptDismissed: boolean;
};

const INITIAL: PushState = { status: "loading", busy: false, error: null, promptDismissed: false };

let state = INITIAL;
let config: { publicKey: string; userId: string } | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function setState(patch: Partial<PushState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

export function subscribePushState(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getPushState = () => state;
export const getServerPushState = () => INITIAL;

const optInKey = (userId: string) => `family.push.optIn.${userId}`;
const dismissKey = (userId: string) => `family.push.dismissed.${userId}`;

function readFlag(key: string) {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string, on: boolean) {
  try {
    if (on) {
      window.localStorage.setItem(key, "1");
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

export function isInstalledApp(): boolean {
  if (inNativeShell()) {
    return true;
  }
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return (
    standalone ||
    (typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches)
  );
}

function pushSupported() {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function decodeKey(value: string): Uint8Array<ArrayBuffer> {
  const base64 = (value + "=".repeat((4 - (value.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

function sameKey(subscription: PushSubscription, key: Uint8Array) {
  const current = subscription.options?.applicationServerKey;
  if (!current) {
    return true;
  }
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((byte, index) => byte === key[index]);
}

async function currentSubscription() {
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
}

function send(path: string, method: string, body: unknown) {
  return api<void>(path, { method, body: JSON.stringify(body) });
}

async function register(publicKey: string) {
  await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  const registration = await navigator.serviceWorker.ready;
  const key = decodeKey(publicKey);
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !sameKey(subscription, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await send("/api/bff/push", "POST", subscription.toJSON());
}

async function registerShell() {
  await send("/api/mobile/push", "POST", { token: await shellPush.token(), platform: shellPush.platform() });
}

async function syncShell() {
  const { available, userId } = await api<{ available: boolean; userId: string }>("/api/mobile/push");
  if (!available || !(await shellPush.available())) {
    setState({ status: "unavailable" });
    return;
  }
  config = { publicKey: "", userId };
  setState({ promptDismissed: readFlag(dismissKey(userId)) });
  const permission = await shellPush.permission();
  if (permission === "denied") {
    setState({ status: "blocked" });
  } else if (permission === "granted" && readFlag(optInKey(userId))) {
    await registerShell();
    setState({ status: "on" });
  } else {
    setState({ status: "off" });
  }
}

async function sync() {
  try {
    if (inNativeShell()) {
      await syncShell();
      return;
    }
    const { publicKey, userId } = await api<{ publicKey: string | null; userId: string }>("/api/bff/push");
    if (!publicKey) {
      setState({ status: "unavailable" });
      return;
    }
    config = { publicKey, userId };
    setState({ promptDismissed: readFlag(dismissKey(userId)) });
    if (!isInstalledApp()) {
      setState({ status: "browser" });
      return;
    }
    if (!pushSupported()) {
      setState({ status: "unsupported" });
      return;
    }
    if (Notification.permission === "denied") {
      setState({ status: "blocked" });
      return;
    }
    if (readFlag(optInKey(userId)) && Notification.permission === "granted") {
      await register(publicKey);
      setState({ status: "on" });
      return;
    }
    // A subscription left by someone else on this device must not keep receiving their notifications.
    const leftover = await currentSubscription();
    await leftover?.unsubscribe();
    setState({ status: "off" });
  } catch {
    setState({ status: "error", error: "Notification settings could not be loaded." });
  }
}

/** Loads this device's state once per app load and re-syncs an existing opt-in. */
export function loadPushState(): Promise<void> {
  loading ??= sync();
  return loading;
}

export function reloadPushState(): Promise<void> {
  setState({ status: "loading", error: null });
  loading = sync();
  return loading;
}

async function run(fallback: string, work: () => Promise<void>): Promise<boolean> {
  if (state.busy) {
    return false;
  }
  setState({ busy: true, error: null });
  try {
    await work();
    return true;
  } catch (error) {
    const message = error instanceof Error && error.name === "Error" && error.message ? error.message : fallback;
    setState({ error: message });
    return false;
  } finally {
    setState({ busy: false });
  }
}

export function enablePush() {
  return run("Notifications could not be turned on. Try again.", async () => {
    if (!config) {
      return;
    }
    const shell = inNativeShell();
    const permission = shell ? await shellPush.requestPermission() : await Notification.requestPermission();
    if (permission !== "granted") {
      setState({ status: permission === "denied" ? "blocked" : "off" });
      return;
    }
    await (shell ? registerShell() : register(config.publicKey));
    writeFlag(optInKey(config.userId), true);
    setState({ status: "on" });
  });
}

export function disablePush() {
  return run("Notifications could not be turned off. Try again.", async () => {
    if (!config) {
      return;
    }
    if (inNativeShell()) {
      await api<void>("/api/mobile/push", { method: "DELETE" });
    }
    const subscription = inNativeShell() ? null : await currentSubscription();
    if (subscription) {
      await send("/api/bff/push", "DELETE", { endpoint: subscription.endpoint });
      await subscription.unsubscribe();
    }
    writeFlag(optInKey(config.userId), false);
    // Turning notifications off on purpose should not bring the prompt back.
    writeFlag(dismissKey(config.userId), true);
    setState({ status: "off", promptDismissed: true });
  });
}

export function testPush() {
  return run("The test notification could not be sent.", async () => {
    if (inNativeShell()) {
      await api<void>("/api/mobile/push/test", { method: "POST" });
      return;
    }
    const subscription = await currentSubscription();
    if (!subscription) {
      setState({ status: "off" });
      throw new Error("Notifications are off on this device");
    }
    await send("/api/bff/push/test", "POST", { endpoint: subscription.endpoint });
  });
}

export function dismissPushPrompt() {
  if (config) {
    writeFlag(dismissKey(config.userId), true);
  }
  setState({ promptDismissed: true });
}

/** Clears delivered notifications from the screen when signing out. */
export async function clearShownNotifications() {
  if (inNativeShell()) {
    await shellPush.clear().catch(() => undefined);
    return;
  }
  if (!pushSupported()) {
    return;
  }
  try {
    const registration = await navigator.serviceWorker.getRegistration("/");
    (await registration?.getNotifications())?.forEach((notification) => notification.close());
  } catch {
    // Sign-out continues either way.
  }
}
