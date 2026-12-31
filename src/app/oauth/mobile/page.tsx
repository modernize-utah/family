import { io } from "next/cache";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";
import { MobileSignInConfirm } from "@/components/mobile-sign-in-confirm";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { householdName } from "@/lib/person-name";
import { switchAccountAction } from "@/server/auth/actions";
import { signedInUserId } from "@/server/auth/actor";
import { authenticateSessionActor } from "@/server/auth/session-actor";
import { findPersonForUser } from "@/server/db/profile-records";
import { getMobileAuthServer } from "@/server/mobile/auth";

export const instant = false;

export const metadata: Metadata = { title: "Sign in to the app", robots: { index: false } };

function Frame({ title, description, children }: { title: string; description: string; children?: React.ReactNode }) {
  return (
    <main id="main" className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <BrandLogo href="/" size={64} withWordmark={false} className="mb-1" />
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        {children ? <CardContent className="flex flex-col gap-2 text-sm">{children}</CardContent> : null}
      </Card>
    </main>
  );
}

export default async function MobileAuthorizePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") {
      params.set(key, value);
    }
  }
  await io();
  const server = getMobileAuthServer();
  if (!server) {
    return <Frame title="Sign-in is unavailable" description="This app is not fully configured." />;
  }
  const check = server.check(params);
  if (!check.ok) {
    return <Frame title="Can't sign in" description={check.error} />;
  }
  const query = params.toString();
  const returnTo = `/oauth/mobile?${query}`;
  const actor = await authenticateSessionActor();
  const userId = actor ? signedInUserId(actor) : null;
  if (!userId) {
    redirect(`/sign-in?callbackUrl=${encodeURIComponent(returnTo)}`);
  }
  const person = await findPersonForUser(userId);
  const name = householdName(person, "this account");

  return (
    <Frame title="Sign in to the Family app" description={`You're signed in as ${name}. Continue only if you just opened the Family app.`}>
      <MobileSignInConfirm query={query} name={name} />
      <form action={switchAccountAction}>
        <input type="hidden" name="redirectTo" value={returnTo} />
        <Button type="submit" variant="outline" className="w-full">
          Use a different account
        </Button>
      </form>
    </Frame>
  );
}
