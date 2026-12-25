import {
  muAuth,
  muAuthCallbackPath,
  muAuthCallbackUrl,
  muAuthChildSignInUrl,
  muAuthHandlerUrl,
  muAuthIssuer,
  muAuthProviderId,
  muAuthTokenFetch,
  signInRedirectPath,
} from "@/server/auth/mu-auth";

describe("sign-in return path", () => {
  it("keeps a local path and drops anything else", () => {
    expect(signInRedirectPath("/families")).toBe("/families");
    expect(signInRedirectPath("https://mu-auth.org")).toBe("/home");
    expect(signInRedirectPath("//mu-auth.org")).toBe("/home");
    expect(signInRedirectPath(undefined)).toBe("/home");
  });
});

describe("child sign-in URL", () => {
  it("sends a Modernize Utah authorize URL to child sign-in and keeps the return path", () => {
    const authorize =
      "https://mu-auth.org/oauth/authorize?response_type=code&client_id=muc_test&state=abc";
    const child = new URL(muAuthChildSignInUrl(authorize));
    expect(child.origin).toBe("https://mu-auth.org");
    expect(child.pathname).toBe("/sign-in/child");
    expect(child.searchParams.get("client_id")).toBe("muc_test");
    expect(child.searchParams.get("return_to")).toBe(
      "/oauth/authorize?response_type=code&client_id=muc_test&state=abc",
    );
  });

  it("leaves a non-authorize URL unchanged", () => {
    expect(muAuthChildSignInUrl("https://familyis.life/sign-in?error=OAuthCallback")).toBe(
      "https://familyis.life/sign-in?error=OAuthCallback",
    );
  });
});

describe("mu-auth provider", () => {
  it("follows the Modernize Utah authorization-code flow", async () => {
    process.env.MU_AUTH_CLIENT_ID = "muc_test";
    process.env.MU_AUTH_SECRET = "mus_test";
    const provider = muAuth();

    expect(provider.id).toBe(muAuthProviderId);
    expect(provider.issuer).toBe(muAuthIssuer());
    expect(provider.type).toBe("oauth");
    expect(provider.checks).toEqual(["pkce", "state"]);
    expect(provider.authorization).toMatchObject({
      url: "https://mu-auth.org/oauth/authorize",
      params: { scope: "openid profile email", redirect_uri: muAuthCallbackUrl() },
    });
    expect(muAuthCallbackPath).toBe("/api/v1/auth/callback");
    expect(muAuthHandlerUrl("https://familyis.life/api/v1/auth/callback?code=abc&state=xyz").href).toBe(
      "https://familyis.life/api/auth/callback/mu-auth?code=abc&state=xyz",
    );
    expect(provider.token).toMatchObject({ url: "https://mu-auth.org/oauth/token" });
    if (typeof provider.token === "string" || !provider.token?.conform) {
      throw new Error("token response conform is missing");
    }
    const accepted = await provider.token.conform(
      Response.json({
        access_token: "access",
        token_type: "Bearer",
        id_token: "header.payload.sig",
      }),
    );
    expect(await accepted?.json()).toEqual({ access_token: "access", token_type: "Bearer" });
    expect(provider.userinfo).toBe("https://mu-auth.org/oauth/userinfo");
    expect(provider.client?.token_endpoint_auth_method).toBe("client_secret_post");
    expect(provider.profile?.({ sub: "user_1", email: "person@example.org", name: "Person" }, {})).toMatchObject({
      id: "user_1",
      email: "person@example.org",
      name: "Person",
    });
  });

  it("uses the familyis.life callback and rewrites the token redirect URI", async () => {
    const previousAuthUrl = process.env.AUTH_URL;
    const previousAppUrl = process.env.NEXT_PUBLIC_APP_URL;
    process.env.AUTH_URL = "https://familyis.life";
    process.env.NEXT_PUBLIC_APP_URL = "https://familyis.life";
    const fetchMock = jest.fn(async () => new Response("{}", { status: 200 }));
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as typeof fetch;

    try {
      const provider = muAuth();
      expect(muAuthCallbackUrl()).toBe("https://familyis.life/api/v1/auth/callback");
      expect(provider.authorization).toMatchObject({
        params: { redirect_uri: "https://familyis.life/api/v1/auth/callback" },
      });
      const body = new URLSearchParams({
        grant_type: "authorization_code",
        redirect_uri: "https://familyis.life/api/auth/callback/mu-auth",
        code: "abc",
      });
      await muAuthTokenFetch(muAuthCallbackUrl())("https://mu-auth.org/oauth/token", { method: "POST", body });
      expect(body.get("redirect_uri")).toBe("https://familyis.life/api/v1/auth/callback");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.fetch = originalFetch;
      if (previousAuthUrl === undefined) {
        delete process.env.AUTH_URL;
      } else {
        process.env.AUTH_URL = previousAuthUrl;
      }
      if (previousAppUrl === undefined) {
        delete process.env.NEXT_PUBLIC_APP_URL;
      } else {
        process.env.NEXT_PUBLIC_APP_URL = previousAppUrl;
      }
    }
  });
});
