import type { Metadata } from "next";
import Link from "next/link";
import { AutoStartMuAuth } from "@/components/auto-start-mu-auth";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { signInWithMuAuth } from "@/server/auth/actions";
import { muAuthConfigured, signInRedirectPath } from "@/server/auth/mu-auth";

export const instant = false;

export function generateMetadata(): Metadata {
  return { title: muAuthConfigured() ? "Sign in" : "Sign-in is not configured" };
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
}) {
  const { callbackUrl, error } = await searchParams;
  const redirectTo = signInRedirectPath(callbackUrl);
  const configured = muAuthConfigured();

  if (configured && !error) {
    return (
      <main id="main" className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
        <BrandLogo href="/" size={72} withWordmark={false} preload />
        <AutoStartMuAuth redirectTo={redirectTo} />
      </main>
    );
  }

  return (
    <main id="main" className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <BrandLogo href="/" size={64} withWordmark={false} className="mb-1" />
          <CardTitle>{configured ? "Sign in" : "Sign-in is not configured"}</CardTitle>
          <CardDescription>
            {configured
              ? "Modernize Utah could not complete sign-in. Try again."
              : "Use your Modernize Utah account. New and returning accounts use the same sign-in."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {configured ? (
            <form action={signInWithMuAuth}>
              <input type="hidden" name="redirectTo" value={redirectTo} />
              <Button type="submit" className="w-full">
                Continue with Modernize Utah
              </Button>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">
              Set <code>AUTH_SECRET</code>, <code>DATABASE_URL</code>, <code>MU_AUTH_CLIENT_ID</code>,
              and <code>MU_AUTH_SECRET</code> before sign-in can start.
            </p>
          )}
          <Button asChild variant="ghost">
            <Link href="/">Back to home</Link>
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
