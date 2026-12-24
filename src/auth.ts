import { PrismaAdapter } from "@auth/prisma-adapter";
import NextAuth, { customFetch, type Session } from "next-auth";
import type { Provider } from "next-auth/providers";
import { muAuth, muAuthCallbackUrl, muAuthConfigured, muAuthTokenFetch } from "@/server/auth/mu-auth";
import { ensurePersonalTenant } from "@/server/db/records";
import { addClaimedPersonToFamilyConversations } from "@/server/db/chat-records";
import { ensureDefaultFamilyForUser } from "@/server/db/family-records";
import { claimInvitesForUser, ensurePersonForUser, ensureProfile } from "@/server/db/profile-records";
import { getPrisma, hasDatabase } from "@/server/db/client";

export const { handlers, auth, signIn, signOut } = NextAuth((request) => {
  const providers: Provider[] = [];
  if (muAuthConfigured()) {
    providers.push({
      ...muAuth(request),
      options: {
        [customFetch]: muAuthTokenFetch(muAuthCallbackUrl(request)),
      },
    });
  }
  const base = {
    secret: process.env.AUTH_SECRET,
    trustHost: true,
    useSecureCookies: process.env.NODE_ENV === "production",
    session: { strategy: "database" as const },
    pages: {
      signIn: "/sign-in",
    },
    providers,
    callbacks: {
      session({ session, user }: { session: Session; user: { id: string } }) {
        session.user.id = user.id;
        return session;
      },
      authorized() {
        return true;
      },
    },
  };
  if (!hasDatabase()) {
    return base;
  }
  return {
    ...base,
    adapter: PrismaAdapter(getPrisma() as never),
    events: {
      async signIn({
        user,
      }: {
        user: { id?: string; name?: string | null; email?: string | null; image?: string | null };
      }) {
        if (!user.id) {
          return;
        }
        await ensurePersonalTenant({ id: user.id, name: user.name, email: user.email });
        await claimInvitesForUser({ id: user.id, email: user.email });
        const person = await ensurePersonForUser({ id: user.id, name: user.name, email: user.email });
        await addClaimedPersonToFamilyConversations(user.id, person.id);
        await ensureDefaultFamilyForUser(user.id);
        await ensureProfile({ id: user.id, name: user.name, email: user.email, image: user.image });
      },
    },
  };
});
