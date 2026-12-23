import { applyScope } from "@/server/tenancy/apply-scope";
import { TenantScopeError } from "@/server/tenancy/errors";

const tenant = { type: "tenant", tenantId: "tenant_acme" } as const;

describe("applyScope", () => {
  it("forces the active tenant onto reads and writes", () => {
    expect(applyScope(tenant, "Note", "findMany", { where: { title: "Hello" } }).where).toEqual({
      AND: [{ title: "Hello" }, { tenantId: "tenant_acme" }],
    });

    expect(applyScope(tenant, "Note", "create", { data: { title: "Hello" } }).data).toEqual({
      title: "Hello",
      tenantId: "tenant_acme",
    });
  });

  it("rejects a query that names a different tenant", () => {
    expect(() =>
      applyScope(tenant, "Note", "findMany", { where: { tenantId: "tenant_other" } }),
    ).toThrow(TenantScopeError);
  });

  it("scopes family reads to the active family", () => {
    expect(
      applyScope({ type: "family", familyId: "family_1", userId: "user_12345678" }, "FamilyMembership", "findMany", {})
        .where,
    ).toEqual({
      AND: [{}, { familyId: "family_1" }],
    });
  });
});
