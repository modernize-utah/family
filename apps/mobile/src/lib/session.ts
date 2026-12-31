import { createApiClient, createAuthorizedFetch, createHooks } from "@family/core";
import {
  APP_REDIRECT_URI,
  createTokenSession,
  EXPO_CLIENT_ID,
  finishSignIn,
  linkRedirectUri,
  startSignIn,
  type CryptoProvider,
} from "@family/mobile-auth";
import { QueryClient } from "@tanstack/react-query";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { fetch as streamingFetch } from "expo/fetch";
import { Platform } from "react-native";

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "https://familyis.life").replace(/\/$/, "");

const listeners = new Set<() => void>();
export function onSessionEnded(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const session = createTokenSession({
  issuer: API_URL,
  clientId: EXPO_CLIENT_ID,
  storage: {
    get: (key) => SecureStore.getItemAsync(key),
    set: (key, value) => SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }),
    remove: (key) => SecureStore.deleteItemAsync(key),
  },
  onSignedOut: () => listeners.forEach((listener) => listener()),
});

export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });
export const api = createApiClient({ baseUrl: API_URL, tokens: session });
export const {
  useMe,
  useDefaultFamily,
  useTaskLists,
  useCreateTask,
  useUpdateTask,
  useFamilyMembers,
  useTurns,
  useTurn,
  useAdvanceTurn,
  useSkipTurn,
  useGotoTurn,
  useCompleteTurn,
  useCheckTurnTask,
  useCheckTurnChecklistItem,
  useReviewTurnTask,
  useReadyAlerts,
  useDismissReadyAlert,
  useDismissResponsibilityReminder,
} = createHooks(api);

const authorizedStream = createAuthorizedFetch({ tokens: session, fetch: streamingFetch as unknown as typeof fetch });
export const chatFetch = ((input: string, init?: RequestInit) => authorizedStream(String(input), init)) as typeof fetch;

const crypto: CryptoProvider = {
  randomBytes: (length) => Crypto.getRandomBytes(length),
  sha256: async (input) =>
    new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new TextEncoder().encode(input))),
};

function supportsVerifiedLinks() {
  if (process.env.EXPO_PUBLIC_VERIFIED_LINKS !== "true" || !API_URL.startsWith("https:")) return false;
  if (Platform.OS !== "ios") return true;
  const [major, minor = 0] = String(Platform.Version).split(".").map(Number);
  return major > 17 || (major === 17 && minor >= 4);
}

/** Resolves to false when the person cancels. */
export async function signIn(): Promise<boolean> {
  const verified = supportsVerifiedLinks();
  const redirectUri = verified ? linkRedirectUri(API_URL) : APP_REDIRECT_URI;
  const { url, pending } = await startSignIn({ issuer: API_URL, clientId: EXPO_CLIENT_ID, redirectUri }, crypto);
  const result = await WebBrowser.openAuthSessionAsync(url, redirectUri, { preferUniversalLinks: verified });
  if (result.type !== "success") return false;
  await session.signIn(finishSignIn(pending, result.url));
  return true;
}

export const openWebsite = (path: string) => void WebBrowser.openBrowserAsync(`${API_URL}${path}`);
