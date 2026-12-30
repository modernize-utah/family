import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { auth } from "@/auth";
import { AppShell } from "@/components/app-shell";
import { OnboardingGateClient } from "@/components/onboarding-gate";
import { Button } from "@/components/ui/button";
import { UnlockResetGate } from "@/components/unlock-reset";
import { hasDatabase } from "@/server/db/client";

export const instant = false;

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <UnlockResetGate>
      <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading workspace…</p>}>
        <Gate>{children}</Gate>
      </Suspense>
    </UnlockResetGate>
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
    redirect("/sign-in?callbackUrl=/home");
  }

  return (
    <AppShell
      user={{
        name: session.user.name,
        email: session.user.email,
        image: session.user.image,
      }}
    >
      <OnboardingGateClient>{children}</OnboardingGateClient>
    </AppShell>
  );
}
