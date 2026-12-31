import { runWithActingContext } from "@/server/auth/acting-context";
import { appOrigin } from "@/server/auth/origin";
import { authenticateSessionActor } from "@/server/auth/session-actor";
import { getContactTransferService } from "@/server/composition";
import { CONTACTS_OAUTH_COOKIE, contactsOAuthCookie, readContactsOAuthState, type ContactProvider } from "@/server/contacts-transfer/providers";
import { readCookieValue } from "@/server/tasks/google-oauth";
import { ValidationError } from "@/server/tenancy/errors";

export async function handleContactsCallback(provider: ContactProvider, request: Request) {
  const params = new URL(request.url).searchParams;
  const state = readContactsOAuthState(readCookieValue(request.headers.get("cookie"), CONTACTS_OAUTH_COOKIE));
  const redirect = (path: string) =>
    new Response(null, {
      status: 302,
      headers: { Location: new URL(path, appOrigin()).toString(), "Set-Cookie": contactsOAuthCookie(null), "Cache-Control": "no-store" },
    });
  if (!state || state.provider !== provider) return redirect("/families");
  const fail = (reason: string) => redirect(`/families/${state.familySlug}/${state.section}/import?error=${reason}`);
  const actor = await authenticateSessionActor(request);
  if (!actor) return fail("expired");
  if (params.get("error")) return fail("denied");
  const code = params.get("code");
  if (!code || params.get("state") !== state.state) return fail("expired");
  try {
    return redirect(await runWithActingContext(actor, () => getContactTransferService().finishProvider(actor, provider, state, code)));
  } catch (error) {
    if (error instanceof ValidationError) return fail("empty");
    console.error("Contacts provider import failed", provider, error instanceof Error ? error.message : "unknown");
    return fail("failed");
  }
}
