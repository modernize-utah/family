import {
  APP_REDIRECT_URI,
  CAPACITOR_CLIENT_ID,
  finishSignIn,
  isCallbackUrl,
  isWrapperUserAgent,
  linkRedirectUri,
  SignInError,
  startSignIn,
  type CryptoProvider,
  type PendingSignIn,
} from "@family/mobile-auth";
import { api } from "@/lib/api";

type Bridge = {
  getPlatform?: () => string;
  isPluginAvailable?: (name: string) => boolean;
  nativePromise: <T>(plugin: string, method: string, options?: object) => Promise<T>;
  addListener: (plugin: string, event: string, callback: (data: never) => void) => { remove: () => Promise<void> };
};

const bridge = () => (typeof window === "undefined" ? undefined : (window as { Capacitor?: Bridge }).Capacitor);

export const inNativeShell = () => typeof navigator !== "undefined" && isWrapperUserAgent(navigator.userAgent);

const hasPlugin = (name: string) => Boolean(inNativeShell() && bridge()?.isPluginAvailable?.(name));

function call<T = void>(plugin: string, method: string, options: object = {}): Promise<T> {
  const cap = bridge();
  if (!cap?.nativePromise || !hasPlugin(plugin)) {
    return Promise.reject(new Error("This feature is not available in the app"));
  }
  return cap.nativePromise<T>(plugin, method, options);
}

function listen<T>(plugin: string, event: string, callback: (data: T) => void) {
  const handle = hasPlugin(plugin) ? bridge()?.addListener(plugin, event, callback as (data: never) => void) : undefined;
  return () => void handle?.remove();
}

/* Sign-in */

const PENDING_KEY = "family.mobile.pending";

const webCrypto: CryptoProvider = {
  randomBytes: (length) => crypto.getRandomValues(new Uint8Array(length)),
  sha256: async (input) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input))),
};

function readPending(): PendingSignIn | null {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null") as PendingSignIn | null;
  } catch {
    return null;
  }
}

export const shellSignInAvailable = () => hasPlugin("FamilyShell");

/** Opens sign-in in the system browser. The result arrives through `completeShellSignIn`. */
export async function startShellSignIn() {
  const issuer = window.location.origin;
  const { verifiedLinks } = await call<{ verifiedLinks: boolean }>("FamilyShell", "info");
  const redirectUri = verifiedLinks && issuer.startsWith("https:") ? linkRedirectUri(issuer) : APP_REDIRECT_URI;
  const { url, pending } = await startSignIn({ issuer, clientId: CAPACITOR_CLIENT_ID, redirectUri }, webCrypto);
  localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  const result = await call<{ url?: string; cancelled?: boolean }>("FamilyShell", "authenticate", { url, redirectUri });
  if (result?.cancelled) {
    localStorage.removeItem(PENDING_KEY);
    throw new SignInError("Sign-in was cancelled", true);
  }
  if (result?.url) {
    await completeShellSignIn(result.url);
  }
}

export async function completeShellSignIn(url: string) {
  const pending = readPending();
  const fallback = pending?.redirectUri === linkRedirectUri(window.location.origin) && isCallbackUrl(url, APP_REDIRECT_URI);
  if (!pending || !(fallback || isCallbackUrl(url, pending.redirectUri))) {
    return;
  }
  const normalized = fallback ? pending.redirectUri + url.slice(APP_REDIRECT_URI.length) : url;
  const grant = finishSignIn(pending, normalized);
  localStorage.removeItem(PENDING_KEY);
  try {
    await api("/api/mobile/session", {
      method: "POST",
      body: JSON.stringify({ code: grant.code, verifier: grant.verifier, redirectUri: grant.redirectUri }),
    });
  } catch {
    throw new SignInError("Sign-in could not be completed. Try again.");
  }
  window.location.replace("/home");
}

export const onShellCallback = (callback: (url: string) => void) =>
  listen<{ url: string }>("FamilyShell", "authCallback", ({ url }) => callback(url));

/** Opens a page of this site in the system browser. */
export const openShellExternal = (path: string) => call("FamilyShell", "openExternal", { path }).catch(() => undefined);

/* Files */

export async function shareShellFile(href: string, filename: string) {
  const response = await fetch(href, { credentials: "include" });
  if (!response.ok) {
    throw new Error("The file could not be downloaded");
  }
  const blob = await response.blob();
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("The file could not be read"));
    reader.readAsDataURL(blob);
  });
  await call("FamilyShell", "shareFile", { data, filename, mimeType: blob.type || "application/octet-stream" });
}

/* Push */

type Permission = "granted" | "denied" | "prompt" | "prompt-with-rationale";
const FCM = "FirebaseMessaging";
const permissionOf = async (method: string) => (await call<{ receive: Permission }>(FCM, method)).receive;

export const shellPush = {
  platform: () => bridge()?.getPlatform?.() ?? "",
  async available() {
    return hasPlugin(FCM) && (await call<{ isAvailable: boolean }>(FCM, "isAvailable")).isAvailable;
  },
  permission: () => permissionOf("checkPermissions"),
  requestPermission: () => permissionOf("requestPermissions"),
  token: async () => (await call<{ token: string }>(FCM, "getToken")).token,
  clear: () => call(FCM, "removeAllDeliveredNotifications"),
  onOpen: (callback: (url: string) => void) =>
    listen<{ notification?: { data?: { url?: unknown } } }>(FCM, "notificationActionPerformed", (event) => {
      const url = event.notification?.data?.url;
      if (typeof url === "string" && url.startsWith("/") && !url.startsWith("//") && !url.includes("\\")) {
        callback(url);
      }
    }),
};
