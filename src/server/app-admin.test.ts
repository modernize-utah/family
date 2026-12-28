import { isAppAdminEmail } from "@/server/app-admin";

describe("isAppAdminEmail", () => {
  const original = process.env.APP_ADMIN_EMAILS;

  afterEach(() => {
    process.env.APP_ADMIN_EMAILS = original;
  });

  it("matches allowlisted emails case-insensitively", () => {
    process.env.APP_ADMIN_EMAILS = "Admin@Example.com, other@example.com";
    expect(isAppAdminEmail("admin@example.com")).toBe(true);
    expect(isAppAdminEmail("nobody@example.com")).toBe(false);
  });
});
