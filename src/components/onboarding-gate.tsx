"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useMe } from "@/hooks/use-me";

export function OnboardingGateClient({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const me = useMe();
  const needsOnboarding = Boolean(me.data && !me.data.onboardingComplete && !me.data.proxy?.active);

  useEffect(() => {
    if (needsOnboarding && pathname !== "/onboarding") {
      router.replace("/onboarding");
    }
  }, [needsOnboarding, pathname, router]);

  if (needsOnboarding && pathname !== "/onboarding") {
    return <p className="text-sm text-muted-foreground">Finish your profile to continue.</p>;
  }
  return children;
}
