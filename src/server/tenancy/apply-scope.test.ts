import { applyScope } from "@/server/tenancy/apply-scope";
import { TenantScopeError } from "@/server/tenancy/errors";

const tenant = { type: "tenant", tenantId: "tenant_acme" } as const;

describe("applyScope", () => {
  it("forces the active tenant onto reads and writes", () => {
    expect(applyScope(tenant, "Membership", "findMany", { where: { role: "owner" } }).where).toEqual({
      AND: [{ role: "owner" }, { tenantId: "tenant_acme" }],
    });

    expect(applyScope(tenant, "Membership", "create", { data: { role: "owner" } }).data).toEqual({
      role: "owner",
      tenantId: "tenant_acme",
    });
  });

  it("rejects a query that names a different tenant", () => {
    expect(() =>
      applyScope(tenant, "Membership", "findMany", { where: { tenantId: "tenant_other" } }),
    ).toThrow(TenantScopeError);
  });

  it("lets a signed-in user read notes", () => {
    expect(
      applyScope({ type: "user", userId: "user_12345678" }, "Note", "findMany", { where: { personId: "person_1" } })
        .where,
    ).toEqual({ personId: "person_1" });
    expect(
      applyScope({ type: "user", userId: "user_12345678" }, "NoteImage", "findMany", { where: { noteId: "note_1" } })
        .where,
    ).toEqual({ noteId: "note_1" });
  });

  it("lets a signed-in user read another person's profile biography", () => {
    expect(
      applyScope({ type: "user", userId: "user_12345678" }, "Profile", "findFirst", {
        where: { userId: "user_other" },
      }).where,
    ).toEqual({ userId: "user_other" });
  });

  it("keeps profile writes on the signed-in user", () => {
    expect(() =>
      applyScope({ type: "user", userId: "user_12345678" }, "Profile", "updateMany", {
        where: { userId: "user_other" },
        data: { bio: "Nope" },
      }),
    ).toThrow(TenantScopeError);
  });

  it("lets a game code read that game", () => {
    expect(
      applyScope({ type: "game-code", hash: "a".repeat(64) }, "Game", "findFirst", { where: { codeHash: "a".repeat(64) } })
        .where,
    ).toEqual({ codeHash: "a".repeat(64) });
  });

  it("lets a public profile lookup read the matching profile biography", () => {
    expect(
      applyScope({ type: "public-profile", slug: "ada-lovelace" }, "Profile", "findFirst", {
        where: { userId: "user_1" },
      }).where,
    ).toEqual({ userId: "user_1" });
  });

  it("does not add a family id to person-owned custom fields", () => {
    expect(
      applyScope({ type: "family", familyId: "family_1", userId: "user_12345678" }, "CustomField", "updateMany", {
        where: { templateId: "tpl_1" },
        data: { visibility: "private" },
      }).where,
    ).toEqual({ templateId: "tpl_1" });
  });

  it("does not add a family id to person-owned addresses", () => {
    expect(
      applyScope({ type: "family", familyId: "family_1", userId: "user_12345678" }, "PersonAddress", "findMany", {
        where: { personId: "person_1" },
      }).where,
    ).toEqual({ personId: "person_1" });
    expect(
      applyScope({ type: "family", familyId: "family_1", userId: "user_12345678" }, "Address", "create", {
        data: { id: "addr_1", label: "Home" },
      }).data,
    ).toEqual({ id: "addr_1", label: "Home" });
  });

  it("scopes extended family directory reads to the active family", () => {
    expect(
      applyScope({ type: "family", familyId: "family_1", userId: "user_12345678" }, "ExtendedFamilyContact", "findMany", {})
        .where,
    ).toEqual({
      AND: [{}, { familyId: "family_1" }],
    });
  });

  it("scopes family reads to the active family", () => {
    expect(
      applyScope({ type: "family", familyId: "family_1", userId: "user_12345678" }, "FamilyMembership", "findMany", {})
        .where,
    ).toEqual({
      AND: [{}, { familyId: "family_1" }],
    });
  });

  it("scopes assignment reads to the active family", () => {
    expect(
      applyScope({ type: "family", familyId: "family_1", userId: "user_12345678" }, "Assignment", "findMany", {}).where,
    ).toEqual({
      AND: [{}, { familyId: "family_1" }],
    });
  });

  it("scopes turn reads to the active family", () => {
    expect(
      applyScope({ type: "family", familyId: "family_1", userId: "user_12345678" }, "Turn", "findMany", {}).where,
    ).toEqual({
      AND: [{}, { familyId: "family_1" }],
    });
  });

  it("scopes calendar reads to the active family", () => {
    expect(
      applyScope({ type: "family", familyId: "family_1", userId: "user_12345678" }, "CalendarEvent", "findMany", {})
        .where,
    ).toEqual({
      AND: [{}, { familyId: "family_1" }],
    });
  });

  it("lets the calendar job read selected sources", () => {
    expect(applyScope({ type: "calendar-job" }, "GoogleCalendarSource", "findMany", {}).where).toBeUndefined();
    expect(() => applyScope({ type: "calendar-job" }, "Membership", "findMany", {})).toThrow(TenantScopeError);
  });

  it("scopes task list reads to the active family", () => {
    expect(
      applyScope({ type: "family", familyId: "family_1", userId: "user_12345678" }, "GoogleTaskList", "findMany", {})
        .where,
    ).toEqual({
      AND: [{}, { familyId: "family_1" }],
    });
  });

  it("lets the tasks job read connections", () => {
    expect(applyScope({ type: "tasks-job" }, "GoogleTasksConnection", "findMany", {}).where).toBeUndefined();
    expect(() => applyScope({ type: "tasks-job" }, "Membership", "findMany", {})).toThrow(TenantScopeError);
  });

  it("lets the assignment job read due assignments", () => {
    expect(applyScope({ type: "assignment-job" }, "Assignment", "findMany", {}).where).toBeUndefined();
    expect(() => applyScope({ type: "assignment-job" }, "AssignmentComment", "findMany", {})).toThrow(TenantScopeError);
  });

  it("scopes Canvas reads to the active family", () => {
    expect(
      applyScope({ type: "family", familyId: "family_1", userId: "user_12345678" }, "CanvasPlannerItem", "findMany", {})
        .where,
    ).toEqual({
      AND: [{}, { familyId: "family_1" }],
    });
    expect(() =>
      applyScope({ type: "family", familyId: "family_1", userId: "user_12345678" }, "CanvasHost", "findMany", {}),
    ).toThrow(TenantScopeError);
  });

  it("lets the canvas job read connections and hosts", () => {
    expect(applyScope({ type: "canvas-job" }, "CanvasConnection", "findMany", {}).where).toBeUndefined();
    expect(applyScope({ type: "canvas-job" }, "CanvasHost", "findMany", {}).where).toBeUndefined();
    expect(() => applyScope({ type: "canvas-job" }, "CanvasHost", "create", { data: { host: "school.edu" } })).toThrow(
      TenantScopeError,
    );
  });
});
