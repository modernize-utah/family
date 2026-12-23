import type { OAuthConfig } from "next-auth/providers";
import { muAuthIssuer } from "@/lib/mu-auth-issuer";

export { muAuthIssuer };
export const muAuthProviderId = "mu-auth";

type MuAuthProfile = {
  sub: string;
  email?: string;
  name?: string;
};

export function signInRedirectPath(value: string | null | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return "/app";
  }
  return value;
}

export function muAuthConfigured() {
  return Boolean(
    process.env.AUTH_SECRET &&
      process.env.DATABASE_URL &&
      process.env.MU_AUTH_CLIENT_ID &&
      process.env.MU_AUTH_CLIENT_SECRET,
  );
}

/**
 * Modernize Utah sign-in.
 * https://mu-auth.org/documentation
 *
 * Access tokens are HS256 and the server publishes no public key, so this is
 * an OAuth client rather than an OIDC client that would verify an ID token.
 * The token response still includes an HS256 ID token. Auth.js would check
 * that token as RS256 and reject the callback, so the ID token is removed
 * before the response is accepted. The person is read from GET /oauth/userinfo.
 * PKCE S256 and state are required. The confidential client authenticates with
 * client_secret_post. The callback path is /api/auth/callback/mu-auth.
 */
export function muAuth(): OAuthConfig<MuAuthProfile> {
  const issuer = muAuthIssuer();
  return {
    id: muAuthProviderId,
    name: "Modernize Utah",
    type: "oauth",
    issuer,
    clientId: process.env.MU_AUTH_CLIENT_ID,
    clientSecret: process.env.MU_AUTH_CLIENT_SECRET,
    checks: ["pkce", "state"],
    authorization: {
      url: `${issuer}/oauth/authorize`,
      params: { scope: "openid profile email" },
    },
    token: {
      url: `${issuer}/oauth/token`,
      async conform(response: Response) {
        const text = await response.text();
        try {
          const body = JSON.parse(text) as Record<string, unknown>;
          if (body && typeof body === "object" && "id_token" in body) {
            delete body.id_token;
            return Response.json(body, {
              status: response.status,
              statusText: response.statusText,
            });
          }
        } catch {
          // Keep a non-JSON body so the token error still surfaces.
        }
        return new Response(text, {
          status: response.status,
          statusText: response.statusText,
          headers: response.headers,
        });
      },
    },
    userinfo: `${issuer}/oauth/userinfo`,
    client: {
      token_endpoint_auth_method: "client_secret_post",
    },
    profile(profile) {
      return {
        id: profile.sub,
        name: profile.name ?? null,
        email: profile.email ?? null,
        emailVerified: profile.email ? new Date() : null,
      };
    },
  };
}
