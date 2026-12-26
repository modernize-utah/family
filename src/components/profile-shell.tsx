"use client";

import { usePathname } from "next/navigation";
import { ListTabs } from "@/components/layout/list-tabs";
import { PROFILE_SECTION_TABS, isProfileSection, type ProfileSection } from "@/lib/profile-sections";

function sectionFromPath(pathname: string): ProfileSection {
  const segment = pathname.split("/").filter(Boolean)[1] ?? "details";
  return isProfileSection(segment) ? segment : "details";
}

export function ProfileShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <ListTabs label="Profile" tabs={PROFILE_SECTION_TABS} activeId={sectionFromPath(pathname)}>
      {children}
    </ListTabs>
  );
}
