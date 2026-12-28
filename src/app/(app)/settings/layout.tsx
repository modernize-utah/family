import { SettingsShell } from "@/components/settings-shell";

export const instant = false;

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return <SettingsShell>{children}</SettingsShell>;
}
