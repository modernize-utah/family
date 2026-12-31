import { existsSync } from "node:fs";
import type { ExpoConfig } from "expo/config";

const bundleId = "life.familyis.app";
const origin = new URL(process.env.EXPO_PUBLIC_API_URL ?? "https://familyis.life");
const verifiedLinks = process.env.EXPO_PUBLIC_VERIFIED_LINKS === "true" && origin.protocol === "https:";
const androidFirebase = process.env.GOOGLE_SERVICES_JSON ?? (existsSync("./google-services.json") ? "./google-services.json" : undefined);
const iosFirebase = process.env.GOOGLE_SERVICES_PLIST ?? (existsSync("./GoogleService-Info.plist") ? "./GoogleService-Info.plist" : undefined);
const firebase = Boolean(androidFirebase || iosFirebase);

const config: ExpoConfig = {
  name: "Family",
  slug: "family",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  scheme: bundleId,
  userInterfaceStyle: "automatic",
  platforms: ["ios", "android"],
  ios: {
    bundleIdentifier: bundleId,
    googleServicesFile: iosFirebase,
    config: { usesNonExemptEncryption: false },
    associatedDomains: verifiedLinks ? [`applinks:${origin.host}`, `webcredentials:${origin.host}`] : undefined,
  },
  android: {
    package: bundleId,
    googleServicesFile: androidFirebase,
    allowBackup: false,
    intentFilters: verifiedLinks
      ? [
          {
            action: "VIEW",
            autoVerify: true,
            data: [{ scheme: "https", host: origin.host, path: "/mobile/auth/callback" }],
            category: ["BROWSABLE", "DEFAULT"],
          },
        ]
      : undefined,
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-web-browser",
    ["expo-splash-screen", { backgroundColor: "#0B111D", image: "./assets/logo.png", imageWidth: 120 }],
    ...(firebase
      ? ([
          "@react-native-firebase/app",
          "@react-native-firebase/messaging",
          ["expo-build-properties", { ios: { useFrameworks: "static" } }],
        ] as [string, object][])
      : []),
  ],
  extra: { firebase, ...(process.env.EAS_PROJECT_ID ? { eas: { projectId: process.env.EAS_PROJECT_ID } } : {}) },
};

export default config;
