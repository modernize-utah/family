import { notificationRoute } from "@family/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isRunningInExpoGo } from "expo";
import Constants from "expo-constants";
import { router, type Href } from "expo-router";
import { useEffect } from "react";
import { Alert, PermissionsAndroid, Platform } from "react-native";
import { api, openWebsite, queryClient } from "./session";

type Status = { available: boolean; enabled: boolean };
const KEY = ["mobile-push"];

function firebase() {
  if (!Constants.expoConfig?.extra?.firebase || isRunningInExpoGo()) return null;
  try {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const app = require("@react-native-firebase/app") as typeof import("@react-native-firebase/app");
    if (app.getApps().length === 0) return null;
    const sdk = require("@react-native-firebase/messaging") as typeof import("@react-native-firebase/messaging");
    return { sdk, messaging: sdk.getMessaging() };
  } catch {
    return null;
  }
}

const register = (token: string) =>
  api("/api/mobile/push", { method: "POST", body: JSON.stringify({ token, platform: Platform.OS }) });

const status = () => api<Status>("/api/mobile/push");

async function permitted(request: boolean) {
  const fb = firebase();
  if (!fb) return false;
  if (Platform.OS === "android") {
    if (Number(Platform.Version) < 33) return true;
    const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
    return request
      ? (await PermissionsAndroid.request(permission)) === PermissionsAndroid.RESULTS.GRANTED
      : PermissionsAndroid.check(permission);
  }
  const result = await (request ? fb.sdk.requestPermission(fb.messaging) : fb.sdk.hasPermission(fb.messaging));
  return result === fb.sdk.AuthorizationStatus.AUTHORIZED || result === fb.sdk.AuthorizationStatus.PROVISIONAL;
}

export function usePush() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: KEY, queryFn: status, enabled: firebase() !== null });
  const toggle = useMutation({
    mutationFn: async (on: boolean) => {
      const fb = firebase();
      if (!fb) return;
      if (!on) {
        await api("/api/mobile/push", { method: "DELETE" });
        await fb.sdk.setAutoInitEnabled(fb.messaging, false);
        return;
      }
      if (!(await permitted(true))) {
        throw new Error("Allow notifications for Family in your device settings, then try again.");
      }
      await fb.sdk.setAutoInitEnabled(fb.messaging, true);
      await register(await fb.sdk.getToken(fb.messaging));
    },
    onSettled: () => client.invalidateQueries({ queryKey: KEY }),
  });
  const test = useMutation({ mutationFn: () => api("/api/mobile/push/test", { method: "POST" }) });
  return { available: Boolean(query.data?.available), enabled: Boolean(query.data?.enabled), toggle, test };
}

/** Opens the matching screen in the app, or the website when the app doesn't have one yet. */
function open(data: Record<string, unknown> | undefined) {
  const url = data?.url;
  if (typeof url === "string" && url.startsWith("/") && !url.startsWith("//") && !url.includes("\\") && url !== "/settings/notifications") {
    const route = notificationRoute(url, data?.tag);
    if (route) router.push(route as Href);
    else openWebsite(url);
  }
}

export function usePushListeners() {
  useEffect(() => {
    const fb = firebase();
    if (!fb) return;
    const { sdk, messaging } = fb;
    const resync = async (token?: string) => {
      if ((await status()).enabled && (await permitted(false))) await register(token ?? (await sdk.getToken(messaging)));
    };
    resync().catch(() => undefined);
    sdk.getInitialNotification(messaging).then((message) => open(message?.data), () => undefined);
    const stops = [
      sdk.onNotificationOpenedApp(messaging, (message) => open(message.data)),
      sdk.onTokenRefresh(messaging, (token) => void resync(token).catch(() => undefined)),
      sdk.onMessage(messaging, (message) => {
        void queryClient.invalidateQueries();
        const { title, body } = message.notification ?? {};
        if (!title) return;
        const url = message.data?.url;
        Alert.alert(title, body, url === "/settings/notifications" ? undefined : [{ text: "Dismiss", style: "cancel" }, { text: "Open", onPress: () => open(message.data) }]);
      }),
    ];
    return () => stops.forEach((stop) => stop());
  }, []);
}
