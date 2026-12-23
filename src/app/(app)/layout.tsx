import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { HiOutlineLogout } from "react-icons/hi";
import { auth } from "@/auth";
import { AppNav } from "@/components/app-nav";
import { BrandLogo } from "@/components/brand-logo";
import { OnboardingGateClient } from "@/components/onboarding-gate";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/server/auth/actions";
import { hasDatabase } from "@/server/db/client";

export const instant = false;

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading workspace…</p>}>
      <Gate>{children}</Gate>
    </Suspense>
  );
}

async function Gate({ children }: { children: React.ReactNode }) {
  await io();
  if (!process.env.AUTH_SECRET || !hasDatabase()) {
    return (
      <main id="main" className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 p-6">
        <h1 className="text-2xl font-semibold">Setup required</h1>
        <p className="text-sm text-muted-foreground">
          Add <code>AUTH_SECRET</code> and <code>DATABASE_URL</code> to open the workspace.
        </p>
        <Button asChild variant="outline">
          <Link href="/">Back to home</Link>
        </Button>
      </main>
    );
  }

  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in?callbackUrl=/workspace");
  }

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-border">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-3 md:px-6">
          <div className="flex items-center justify-between gap-4">
            <BrandLogo href="/families" size={36} />
            <div className="flex items-center gap-3">
              <p className="text-sm text-muted-foreground">{session.user.email ?? session.user.name}</p>
              <form action={signOutAction}>
                <Button type="submit" variant="ghost" size="sm">
                  <HiOutlineLogout aria-hidden />
                  Sign out
                </Button>
              </form>
            </div>
          </div>
          <AppNav />
        </div>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 md:px-6">
        <OnboardingGateClient>{children}</OnboardingGateClient>
      </main>
    </div>
  );
}
