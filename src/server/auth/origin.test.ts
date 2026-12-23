import { cookieMutationAllowed } from "@/server/auth/origin";

describe("cookieMutationAllowed", () => {
  it("allows same-origin browser mutations", () => {
    const request = new Request("http://localhost:3001/api/v1/families", {
      method: "POST",
      headers: { origin: "http://localhost:3001" },
    });
    expect(cookieMutationAllowed(request)).toBe(true);
  });

  it("rejects a cross-origin mutation", () => {
    const request = new Request("http://localhost:3001/api/v1/families", {
      method: "POST",
      headers: { origin: "https://evil.example" },
    });
    expect(cookieMutationAllowed(request)).toBe(false);
  });
});
