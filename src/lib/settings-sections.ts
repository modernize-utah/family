export const SETTINGS_SECTIONS = ["family", "emergency-contacts", "meals", "notifications", "theme", "sign-in", "pincode", "integrations", "workspace", "app"] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export function isSettingsSection(value: string): value is SettingsSection {
  return (SETTINGS_SECTIONS as readonly string[]).includes(value);
}

export const SETTINGS_SECTION_TABS: Array<{
  id: SettingsSection;
  label: string;
  href: string;
  icon: "users" | "phone" | "clipboard-list" | "bell" | "palette" | "user-round" | "hash" | "key-round" | "plug" | "settings";
}> = [
  { id: "family", label: "Family", href: "/settings/family", icon: "users" },
  { id: "emergency-contacts", label: "Emergency Contacts", href: "/settings/emergency-contacts", icon: "phone" },
  { id: "meals", label: "Meals", href: "/settings/meals", icon: "clipboard-list" },
  { id: "notifications", label: "Notifications", href: "/settings/notifications", icon: "bell" },
  { id: "theme", label: "Theme", href: "/settings/theme", icon: "palette" },
  { id: "sign-in", label: "Sign-in", href: "/settings/sign-in", icon: "user-round" },
  { id: "pincode", label: "Pincode", href: "/settings/pincode", icon: "hash" },
  { id: "integrations", label: "Integrations", href: "/settings/integrations", icon: "plug" },
  { id: "workspace", label: "Workspace", href: "/settings/workspace", icon: "key-round" },
  { id: "app", label: "App", href: "/settings/app", icon: "settings" },
];

export function settingsSectionFromPath(pathname: string): SettingsSection {
  const segment = pathname.split("/").filter(Boolean)[1] ?? "family";
  return isSettingsSection(segment) ? segment : "family";
}
