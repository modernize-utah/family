import { isWrapperUserAgent } from "@family/mobile-auth";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { NativeSignIn } from "@/components/native-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { signInChildWithMuAuth, signInWithMuAuth } from "@/server/auth/actions";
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
  const wrapper = isWrapperUserAgent((await headers()).get("user-agent"));

  return (
    <main id="main" className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <BrandLogo href="/" size={64} withWordmark={false} className="mb-1" />
          <CardTitle>{configured ? "Sign in" : "Sign-in is not configured"}</CardTitle>
          <CardDescription>
            {configured
              ? error
                ? "Modernize Utah could not complete sign-in. Try again."
                : wrapper
                  ? "Sign in with your parent or child account in your browser."
                  : "Choose Parent Signin or Child Signin."
              : "Use your Modernize Utah account. New and returning accounts use the same sign-in."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {configured && wrapper ? (
            <NativeSignIn />
          ) : configured ? (
            <>
              <form action={signInWithMuAuth}>
                <input type="hidden" name="redirectTo" value={redirectTo} />
                <Button type="submit" className="w-full">
                  Parent Signin
                </Button>
              </form>
              <form action={signInChildWithMuAuth}>
                <input type="hidden" name="redirectTo" value={redirectTo} />
                <Button type="submit" variant="outline" className="w-full">
                  Child Signin
                </Button>
              </form>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Set <code>AUTH_SECRET</code>, <code>DATABASE_URL</code>, <code>MU_AUTH_CLIENT_ID</code>,
              and <code>MU_AUTH_SECRET</code> before sign-in can start.
            </p>
          )}
          <Button asChild variant="ghost">
            <Link href="/">Back to home</Link>
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            <Link href="/privacy" className="underline-offset-4 hover:underline">
              Privacy policy
            </Link>
            {" · "}
            <Link href="/terms" className="underline-offset-4 hover:underline">
              Terms of service
            </Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
