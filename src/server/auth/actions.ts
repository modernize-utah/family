"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { signIn, signOut } from "@/auth";
import {
  muAuthChildSignInUrl,
  muAuthConfigured,
  muAuthProviderId,
  signInRedirectPath,
} from "@/server/auth/mu-auth";
import { ACTING_PERSON_COOKIE } from "@/server/auth/proxy-cookie";

function requestedRedirect(formData?: FormData) {
  const requested = formData?.get("redirectTo") ?? formData?.get("callbackUrl");
  return signInRedirectPath(typeof requested === "string" ? requested : undefined);
}

export async function signInWithMuAuth(formData?: FormData) {
  const redirectTo = requestedRedirect(formData);
  if (!muAuthConfigured()) {
    redirect("/sign-in");
  }
  await signIn(muAuthProviderId, { redirectTo });
}

export async function signInChildWithMuAuth(formData?: FormData) {
  const redirectTo = requestedRedirect(formData);
  if (!muAuthConfigured()) {
    redirect("/sign-in");
  }
  const authorizeUrl = await signIn(muAuthProviderId, { redirectTo, redirect: false });
  if (typeof authorizeUrl !== "string") {
    redirect("/sign-in");
  }
  redirect(muAuthChildSignInUrl(authorizeUrl));
}

/** Ends the browser session and returns to sign-in, keeping the destination. */
export async function switchAccountAction(formData?: FormData) {
  const redirectTo = requestedRedirect(formData);
  const store = await cookies();
  store.delete(ACTING_PERSON_COOKIE);
  await signOut({ redirect: false });
  redirect(`/sign-in?callbackUrl=${encodeURIComponent(redirectTo)}`);
}

export async function signOutAction() {
  const store = await cookies();
  store.delete(ACTING_PERSON_COOKIE);
  await signOut({ redirect: false });
  redirect("/");
}
