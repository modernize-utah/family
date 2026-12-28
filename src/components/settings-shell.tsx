"use client";

import { usePathname } from "next/navigation";
import { ListTabs } from "@/components/layout/list-tabs";
import { useMe } from "@/hooks/use-me";
import { SETTINGS_SECTION_TABS, settingsSectionFromPath } from "@/lib/settings-sections";

export function SettingsShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const me = useMe();
  const tabs = SETTINGS_SECTION_TABS.filter((tab) => tab.id !== "app" || me.data?.isAppAdmin);
  return (
    <ListTabs label="Settings" tabs={tabs} activeId={settingsSectionFromPath(pathname)}>
      {children}
    </ListTabs>
  );
}
