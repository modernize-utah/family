"use server";

import { redirect } from "next/navigation";
import { signIn, signOut } from "@/auth";
import { muAuthConfigured, muAuthProviderId, signInRedirectPath } from "@/server/auth/mu-auth";

export async function signInWithMuAuth(formData?: FormData) {
  const requested = formData?.get("redirectTo") ?? formData?.get("callbackUrl");
  const redirectTo = signInRedirectPath(typeof requested === "string" ? requested : undefined);
  if (!muAuthConfigured()) {
    redirect("/sign-in");
  }
  await signIn(muAuthProviderId, { redirectTo });
}

export async function signOutAction() {
  await signOut({ redirect: false });
  redirect("/");
}
