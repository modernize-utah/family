import { muAuth, muAuthIssuer, muAuthProviderId, signInRedirectPath } from "@/server/auth/mu-auth";

describe("sign-in return path", () => {
  it("keeps a local path and drops anything else", () => {
    expect(signInRedirectPath("/app/notes")).toBe("/app/notes");
    expect(signInRedirectPath("https://mu-auth.org")).toBe("/app");
    expect(signInRedirectPath("//mu-auth.org")).toBe("/app");
    expect(signInRedirectPath(undefined)).toBe("/app");
  });
});

describe("mu-auth provider", () => {
  it("follows the Modernize Utah authorization-code flow", async () => {
    process.env.MU_AUTH_CLIENT_ID = "muc_test";
    process.env.MU_AUTH_CLIENT_SECRET = "mus_test";
    const provider = muAuth();

    expect(provider.id).toBe(muAuthProviderId);
    expect(provider.issuer).toBe(muAuthIssuer());
    expect(provider.type).toBe("oauth");
    expect(provider.checks).toEqual(["pkce", "state"]);
    expect(provider.authorization).toMatchObject({
      url: "https://mu-auth.org/oauth/authorize",
      params: { scope: "openid profile email" },
    });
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
});
