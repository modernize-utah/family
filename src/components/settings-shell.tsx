"use client";

import { usePathname } from "next/navigation";
import { ListTabs } from "@/components/layout/list-tabs";
import { useMe } from "@/hooks/use-me";
import { usePush } from "@/hooks/use-push";
import { SETTINGS_SECTION_TABS, settingsSectionFromPath } from "@/lib/settings-sections";

export function SettingsShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const me = useMe();
  const push = usePush();
  const tabs = SETTINGS_SECTION_TABS.filter((tab) => {
    if (tab.id === "notifications") {
      return push.status !== "loading" && push.status !== "unavailable";
    }
    if (tab.id === "app") {
      return Boolean(me.data?.isAppAdmin);
    }
    if (tab.id === "sign-in") {
      return Boolean(me.data?.person.username) && !me.data?.proxy?.active;
    }
    return true;
  });
  return (
    <ListTabs label="Settings" tabs={tabs} activeId={settingsSectionFromPath(pathname)}>
      {children}
    </ListTabs>
  );
}
