import { PrismaAdapter } from "@auth/prisma-adapter";
import NextAuth, { customFetch, type Session } from "next-auth";
import type { Provider } from "next-auth/providers";
import { completeUserSignIn } from "@/server/auth/complete-sign-in";
import { muAuth, muAuthCallbackUrl, muAuthConfigured, muAuthTokenFetch } from "@/server/auth/mu-auth";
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
        await completeUserSignIn({
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
        });
      },
    },
  };
});
