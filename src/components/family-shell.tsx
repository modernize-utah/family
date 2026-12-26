"use client";

import { usePathname } from "next/navigation";
import { ListTabs } from "@/components/layout/list-tabs";
import { familySectionFromPath, familySectionTabs } from "@/lib/family-sections";

export function FamilyShell({ familySlug, children }: { familySlug: string; children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <ListTabs label="Family" tabs={familySectionTabs(familySlug)} activeId={familySectionFromPath(pathname)}>
      {children}
    </ListTabs>
  );
}
