import { authenticateApiKey, authenticateRequest } from "@/server/auth/authenticate";
import { hashApiKey } from "@/server/auth/credentials";

const tenantA = "tenant_acme";
const tenantB = "tenant_beta";

function deps(overrides: Partial<Parameters<typeof authenticateRequest>[1]> = {}) {
  return {
    findApiKey: async (hash: string) =>
      hash === hashApiKey("wak_acme") ? { tenantId: tenantA } : null,
    verifyJwt: async (token: string) =>
      token === "user.token.value" ? { userId: "user_1", tenantId: tenantB } : null,
    confirmMembership: async (userId: string, tenantId: string) =>
      userId === "user_1" && tenantId === tenantB,
    ...overrides,
  };
}

describe("authenticateRequest", () => {
  it("maps an API key to its tenant and never to a caller-supplied tenant", async () => {
    const actor = await authenticateRequest(
      new Request("https://app.test/api/v1/notes", { headers: { "x-api-key": "wak_acme" } }),
      deps(),
    );
    expect(actor).toEqual({ tenantId: tenantA, userId: null, method: "api-key" });
  });

  it("rejects an unknown API key", async () => {
    const actor = await authenticateRequest(
      new Request("https://app.test/api/v1/notes", { headers: { "x-api-key": "wak_missing" } }),
      deps(),
    );
    expect(actor).toBeNull();
  });

  it("maps a JWT to its tenant when the user is still a member", async () => {
    const actor = await authenticateRequest(
      new Request("https://app.test/api/v1/notes", {
        headers: { authorization: "Bearer user.token.value" },
      }),
      deps(),
    );
    expect(actor).toEqual({ tenantId: tenantB, userId: "user_1", method: "jwt" });
  });

  it("does not accept a JWT after the membership is removed", async () => {
    const actor = await authenticateRequest(
      new Request("https://app.test/api/v1/notes", {
        headers: { authorization: "Bearer user.token.value" },
      }),
      deps({ confirmMembership: async () => false }),
    );
    expect(actor).toBeNull();
  });
});

describe("authenticateApiKey", () => {
  it("rejects a JWT so MCP stays on API keys", async () => {
    const actor = await authenticateApiKey(
      new Request("https://app.test/mcp", { headers: { authorization: "Bearer user.token.value" } }),
      deps().findApiKey,
    );
    expect(actor).toBeNull();
  });
});
