import { generateApiKey, hashApiKey, readApiKey, readCredential } from "@/server/auth/credentials";

describe("credentials", () => {
  it("stores only a hash of a generated API key", () => {
    const key = generateApiKey();
    expect(key.token.startsWith("wak_")).toBe(true);
    expect(key.hash).toBe(hashApiKey(key.token));
    expect(key.hash).not.toContain(key.token);
  });

  it("reads an API key from either header", () => {
    const headers = new Headers({ "x-api-key": "wak_secret" });
    expect(readCredential(headers)).toEqual({ kind: "api-key", token: "wak_secret" });

    const bearer = new Headers({ authorization: "Bearer wak_secret" });
    expect(readCredential(bearer)).toEqual({ kind: "api-key", token: "wak_secret" });
  });

  it("reads a JWT bearer and rejects unknown schemes", () => {
    const jwt = new Headers({ authorization: "Bearer aaa.bbb.ccc" });
    expect(readCredential(jwt)).toEqual({ kind: "jwt", token: "aaa.bbb.ccc" });
    expect(readCredential(new Headers({ authorization: "Basic aaa" }))).toBeNull();
    expect(readCredential(new Headers({ "x-api-key": "not-a-key" }))).toBeNull();
  });

  it("lets MCP read only an API key", () => {
    expect(readApiKey(new Headers({ authorization: "Bearer aaa.bbb.ccc" }))).toBeNull();
    expect(readApiKey(new Headers({ "x-api-key": "wak_secret" }))).toBe("wak_secret");
  });
});
