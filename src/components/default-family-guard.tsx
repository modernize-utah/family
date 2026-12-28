"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useFamilies } from "@/hooks/use-families";
import { familyPath } from "@/lib/slug";

export function DefaultFamilyGuard({
  familySlug,
  children,
}: {
  familySlug: string;
  children: React.ReactNode;
}) {
  const families = useFamilies();
  const pathname = usePathname();
  const router = useRouter();
  const defaultFamily = families.data?.find((family) => family.default) ?? families.data?.[0] ?? null;
  const matchesDefault =
    Boolean(defaultFamily) && (familySlug === defaultFamily?.slug || familySlug === defaultFamily?.id);

  useEffect(() => {
    if (families.isLoading) {
      return;
    }
    if (!defaultFamily) {
      router.replace("/families/new");
      return;
    }
    if (!matchesDefault) {
      const suffix = pathname.replace(`/families/${familySlug}`, "") || "";
      router.replace(`${familyPath(defaultFamily)}${suffix}`);
    }
  }, [defaultFamily, families.isLoading, familySlug, matchesDefault, pathname, router]);

  if (families.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading family…</p>;
  }
  if (!defaultFamily || !matchesDefault) {
    return <p className="text-sm text-muted-foreground">Opening your immediate family…</p>;
  }
  return children;
}
