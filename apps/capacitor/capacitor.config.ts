import { existsSync } from "node:fs";
import type { CapacitorConfig } from "@capacitor/cli";

const origin = new URL(process.env.FAMILY_ORIGIN ?? "https://familyis.life").origin;
const local = origin.startsWith("http:");
const plugins = (firebaseFile: string) => (existsSync(firebaseFile) ? ["@capacitor-firebase/messaging"] : []);

const config: CapacitorConfig = {
  appId: "life.familyis.app",
  appName: "Family",
  webDir: "www",
  // Must match WRAPPER_USER_AGENT in packages/mobile-auth.
  appendUserAgent: "FamilyWrapper/1",
  backgroundColor: "#0B111D",
  server: {
    // The origin only: iOS treats paths outside this URL as external links.
    url: origin,
    appStartPath: "/home",
    cleartext: local,
  },
  android: { includePlugins: plugins("android/app/google-services.json") },
  ios: { includePlugins: plugins("ios/App/App/GoogleService-Info.plist") },
  plugins: {
    SystemBars: { insetsHandling: "disable" },
    FamilyShell: { verifiedLinks: !local && process.env.FAMILY_VERIFIED_LINKS === "true" },
  },
};

export default config;
