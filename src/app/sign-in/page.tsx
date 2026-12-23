import type { Metadata } from "next";
import Link from "next/link";
import { HiOutlineShieldCheck } from "react-icons/hi2";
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
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  const { callbackUrl } = await searchParams;
  const redirectTo = signInRedirectPath(callbackUrl);

  return (
    <main id="main" className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <HiOutlineShieldCheck className="size-6 text-primary" aria-hidden />
          <CardTitle>Sign in</CardTitle>
          <CardDescription>
            Use your Modernize Utah account. New and returning accounts use the same sign-in.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {muAuthConfigured() ? (
            <form action={signInWithMuAuth}>
              <input type="hidden" name="redirectTo" value={redirectTo} />
              <Button type="submit" className="w-full">
                Continue with Modernize Utah
              </Button>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">
              Set <code>AUTH_SECRET</code>, <code>DATABASE_URL</code>, <code>MU_AUTH_CLIENT_ID</code>,
              and <code>MU_AUTH_CLIENT_SECRET</code> before sign-in can start.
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
