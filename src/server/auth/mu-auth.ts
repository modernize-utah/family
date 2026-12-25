import type { OAuthConfig } from "next-auth/providers";
import { muAuthIssuer } from "@/lib/mu-auth-issuer";

export { muAuthIssuer };
export const muAuthProviderId = "mu-auth";
export const muAuthCallbackPath = "/api/v1/auth/callback";

export function muAuthOrigin(request?: { url: string } | null) {
  for (const value of [process.env.AUTH_URL, process.env.NEXT_PUBLIC_APP_URL]) {
    if (!value) {
      continue;
    }
    try {
      return new URL(value).origin;
    } catch {
      // Ignore a malformed configured origin and keep looking.
    }
  }
  if (request?.url) {
    try {
      return new URL(request.url).origin;
    } catch {
      // Ignore a malformed request URL.
    }
  }
  if (process.env.VERCEL_ENV === "production") {
    return "https://familyis.life";
  }
  return "http://localhost:3000";
}

export function muAuthCallbackUrl(request?: { url: string } | null) {
  return `${muAuthOrigin(request)}${muAuthCallbackPath}`;
}

export function muAuthHandlerUrl(requestUrl: string) {
  const url = new URL(requestUrl);
  url.pathname = `/api/auth/callback/${muAuthProviderId}`;
  return url;
}

export function muAuthTokenFetch(callbackUrl: string): typeof fetch {
  return (input, init) => {
    if (init?.body instanceof URLSearchParams && init.body.has("redirect_uri")) {
      init.body.set("redirect_uri", callbackUrl);
    }
    return fetch(input, init);
  };
}

type MuAuthProfile = {
  sub: string;
  email?: string;
  name?: string;
};

export function signInRedirectPath(value: string | null | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return "/home";
  }
  return value;
}

export function muAuthConfigured() {
  return Boolean(
    process.env.AUTH_SECRET &&
      process.env.DATABASE_URL &&
      process.env.MU_AUTH_CLIENT_ID &&
      process.env.MU_AUTH_SECRET,
  );
}

export function muAuthChildSignInUrl(authorizeUrl: string) {
  const issuer = muAuthIssuer();
  let authorize: URL;
  try {
    authorize = new URL(authorizeUrl, issuer);
  } catch {
    return authorizeUrl;
  }
  if (authorize.origin !== new URL(issuer).origin || authorize.pathname !== "/oauth/authorize") {
    return authorizeUrl;
  }
  const child = new URL("/sign-in/child", authorize.origin);
  const clientId = authorize.searchParams.get("client_id");
  if (clientId) {
    child.searchParams.set("client_id", clientId);
  }
  child.searchParams.set("return_to", `${authorize.pathname}${authorize.search}`);
  return child.toString();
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
 * client_secret_post. The callback path is /api/v1/auth/callback.
 */
export function muAuth(request?: { url: string } | null): OAuthConfig<MuAuthProfile> {
  const issuer = muAuthIssuer();
  const callbackUrl = muAuthCallbackUrl(request);
  return {
    id: muAuthProviderId,
    name: "Modernize Utah",
    type: "oauth",
    issuer,
    clientId: process.env.MU_AUTH_CLIENT_ID,
    clientSecret: process.env.MU_AUTH_SECRET,
    checks: ["pkce", "state"],
    authorization: {
      url: `${issuer}/oauth/authorize`,
      params: { scope: "openid profile email", redirect_uri: callbackUrl },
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
