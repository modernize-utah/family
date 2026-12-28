"use client";

import { usePathname } from "next/navigation";
import { ListTabs } from "@/components/layout/list-tabs";
import { SETTINGS_SECTION_TABS, settingsSectionFromPath } from "@/lib/settings-sections";

export function SettingsShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <ListTabs label="Settings" tabs={SETTINGS_SECTION_TABS} activeId={settingsSectionFromPath(pathname)}>
      {children}
    </ListTabs>
  );
}
