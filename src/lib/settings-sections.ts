export const SETTINGS_SECTIONS = ["family", "password", "pincode", "integrations", "workspace", "app"] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export function isSettingsSection(value: string): value is SettingsSection {
  return (SETTINGS_SECTIONS as readonly string[]).includes(value);
}

export const SETTINGS_SECTION_TABS: Array<{
  id: SettingsSection;
  label: string;
  href: string;
  icon: "users" | "lock" | "hash" | "key-round" | "plug" | "settings";
}> = [
  { id: "family", label: "Family", href: "/settings/family", icon: "users" },
  { id: "password", label: "Password", href: "/settings/password", icon: "lock" },
  { id: "pincode", label: "Pincode", href: "/settings/pincode", icon: "hash" },
  { id: "integrations", label: "Integrations", href: "/settings/integrations", icon: "plug" },
  { id: "workspace", label: "Workspace", href: "/settings/workspace", icon: "key-round" },
  { id: "app", label: "App", href: "/settings/app", icon: "settings" },
];

export function settingsSectionFromPath(pathname: string): SettingsSection {
  const segment = pathname.split("/").filter(Boolean)[1] ?? "family";
  return isSettingsSection(segment) ? segment : "family";
}
