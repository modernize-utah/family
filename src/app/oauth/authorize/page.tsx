import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";
import { OAuthConsent } from "@/components/oauth-consent";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { householdName } from "@/lib/person-name";
import { authenticateSessionActor } from "@/server/auth/session-actor";
import { getOAuthServer } from "@/server/composition";
import { consentEligibility } from "@/server/oauth/consent";

export const instant = false;

export const metadata: Metadata = { title: "Connect an agent", robots: { index: false } };

function Frame({ title, description, children }: { title: string; description: string; children?: React.ReactNode }) {
  return (
    <main id="main" className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <BrandLogo href="/" size={64} withWordmark={false} className="mb-1" />
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        {children ? <CardContent className="flex flex-col gap-4 text-sm">{children}</CardContent> : null}
      </Card>
    </main>
  );
}

export default async function AuthorizePage({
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
  const query = params.toString();
  const server = getOAuthServer();
  if (!server) {
    return <Frame title="Connections are unavailable" description="This app is not fully configured." />;
  }
  const actor = await authenticateSessionActor();
  if (!actor) {
    redirect(`/sign-in?callbackUrl=${encodeURIComponent(`/oauth/authorize?${query}`)}`);
  }
  const check = await server.check(params);
  if (!check.ok) {
    return <Frame title="This agent can't connect" description={check.error} />;
  }
  const eligible = await consentEligibility(actor);
  if (!eligible.ok) {
    return (
      <Frame title="This agent can't connect" description={eligible.reason}>
        <OAuthConsent query={query} canApprove={false} />
      </Frame>
    );
  }
  const { client, redirectUri } = check.request;
  const target = new URL(redirectUri);
  const destination = target.protocol.startsWith("http") ? target.host : target.protocol.replace(":", "");
  const { child, person } = eligible.access;

  return (
    <Frame
      title={`Connect ${client.name}?`}
      description={`This agent is asking to use Family as ${householdName(person)}.`}
    >
      <ul className="list-disc space-y-1 pl-5">
        {child ? (
          <>
            <li>It can see your family, favorites, chores, calendar, lists, school work, and meals.</li>
            <li>It can make small changes, such as checking off chores and suggesting meals.</li>
          </>
        ) : (
          <>
            <li>It can read and change what you can in Family, including messages, calendar, lists, and meals.</li>
            <li>It can read non-secret profile fields. Secret fields stay hidden.</li>
          </>
        )}
        <li>It can&apos;t change passwords, pincodes, or connected integrations.</li>
      </ul>
      <p className="rounded-lg bg-muted p-3">
        You&apos;ll return to <strong className="break-all">{destination}</strong>. The agent chose its own name, so
        continue only if you started this connection.
      </p>
      <p className="text-muted-foreground">You can disconnect it at any time in Settings.</p>
      <OAuthConsent query={query} canApprove />
    </Frame>
  );
}
