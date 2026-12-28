import Link from "next/link";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { HiOutlineKey, HiOutlineServer, HiOutlineShieldCheck } from "react-icons/hi2";
import { auth } from "@/auth";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const instant = false;

export default async function HomePage() {
  await io();
  if (process.env.AUTH_SECRET) {
    const session = await auth();
    if (session?.user) {
      redirect("/home");
    }
  }

  return (
    <main id="main" className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-4 py-16 md:px-6">
      <div className="flex flex-col gap-4">
        <BrandLogo href="/" size={88} withWordmark={false} preload className="w-fit" />
        <p className="text-sm text-muted-foreground">Modernize Utah</p>
        <h1 className="text-4xl font-semibold tracking-tight">Family app boilerplate</h1>
        <p className="max-w-2xl text-muted-foreground">
          Sign in with Modernize Utah. Call the notes API with a JWT or an API key. Point an MCP
          client at <code className="rounded bg-muted px-1.5 py-0.5">/mcp</code> with the same API
          key.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/sign-in">Sign in</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/home">Open workspace</Link>
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          <Link href="/privacy" className="underline-offset-4 hover:underline">
            Privacy policy
          </Link>
          {" · "}
          <Link href="/terms" className="underline-offset-4 hover:underline">
            Terms of service
          </Link>
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <HiOutlineShieldCheck className="size-6 text-primary" aria-hidden />
            <CardTitle>mu-auth</CardTitle>
            <CardDescription>
              People sign in with Modernize Utah. Parents can create a child account there.
            </CardDescription>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <HiOutlineKey className="size-6 text-primary" aria-hidden />
            <CardTitle>JWT or API key</CardTitle>
            <CardDescription>
              <code>/api/v1</code> accepts a Bearer JWT or a <code>wak_</code> API key.
            </CardDescription>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <HiOutlineServer className="size-6 text-primary" aria-hidden />
            <CardTitle>MCP tools</CardTitle>
            <CardDescription>
              <code>notes_list</code> and <code>notes_create</code> match the HTTP API and require an
              API key.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Send <code>Authorization: Bearer wak_…</code> or <code>X-Api-Key</code>.
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
