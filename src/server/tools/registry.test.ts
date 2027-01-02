import { unsafeChatMessage } from "@/lib/ai";
import { createApi } from "@/server/api/create-api";
import type { Actor } from "@/server/auth/actor";
import type { FavoritesService } from "@/server/favorites/favorites-service";
import type { InterestsService } from "@/server/interests/interests-service";
import type { MilestonesService } from "@/server/milestones/milestones-service";
import type { NotesService } from "@/server/notes/notes-service";
import type { FieldsService } from "@/server/privacy/fields-service";
import type { RecipesService } from "@/server/recipes/recipes-service";
import type { MemberInfoService } from "@/server/member-info/member-info-service";
import { EXCLUDED_ROUTES } from "@/server/tools/definitions";
import { apiCaller, CHILD_TOOLS, createToolRegistry } from "@/server/tools/registry";
import { needsApproval } from "@/server/tools/types";

const actor: Actor = { tenantId: "t1", userId: "u1", method: "jwt" };
const secretField = { id: "f2", label: "Locker", value: "LEAKED", valueKind: "short", visibility: "immediate", secret: true, token: "{{field:p:f2:n}}" };
const plainField = { id: "f1", label: "Color", value: "LEAKED", valueKind: "short", visibility: "immediate", secret: false, token: "{{field:p:f1:n}}" };
const fields = {
  visiblePerson: jest.fn(async () => ({
    person: { id: "p", email: "a@b.c", phone: "555" },
    profile: { bio: "<p>Loves <b>chess</b></p>" },
    families: [],
    relationships: [],
    favorites: [{ id: "fav", title: "Chess", retiredAt: null }],
    interests: [{ id: "int", name: "Reading", kind: "interested", level: 4 }],
    milestones: [{ id: "ms", name: "Baptism", type: "baptism" }],
    customFields: [plainField, secretField],
  })),
  visiblePeople: jest.fn(async () => []),
} as unknown as FieldsService;

function registry(options: { child?: boolean; actor?: Actor; api?: jest.Mock } = {}) {
  return createToolRegistry({
    actor: options.actor ?? actor,
    child: options.child ?? false,
    api: options.api ?? jest.fn(async () => ({})),
    fields,
    favorites: {} as FavoritesService,
    recipes: {} as RecipesService,
    interests: {} as InterestsService,
    milestones: {} as MilestonesService,
    memberInfo: {} as MemberInfoService,
  });
}

describe("route coverage", () => {
  const app = createApi({ authenticate: async () => actor, notes: {} as NotesService });
  const routes = new Set(app.routes.filter((r) => r.method !== "ALL").map((r) => `${r.method} ${r.path.replace(/^\/api\/v1/, "")}`));
  const covered = registry().tools.flatMap((tool) => tool.routes);
  const excluded = Object.keys(EXCLUDED_ROUTES);

  it("classifies every API route as a tool or an exclusion", () => {
    expect([...routes].filter((route) => !covered.includes(route) && !excluded.includes(route))).toEqual([]);
  });
  it("has no stale or conflicting entries", () => {
    expect([...covered, ...excluded].filter((route) => !routes.has(route))).toEqual([]);
    expect(covered.filter((route) => excluded.includes(route))).toEqual([]);
  });
  it("uses unique names and keeps the original ones", () => {
    const names = registry().tools.map((tool) => tool.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(
      expect.arrayContaining([
        "notes_list",
        "notes_create",
        "profile_get",
        "profile_interpolate",
        "people_search",
        "responsibility_create",
        "responsibility_instructions_set",
        "responsibility_checklist_item_add",
        "responsibility_task_approve",
        "responsibility_delete",
        ...CHILD_TOOLS,
      ]),
    );
  });
});

it("maps inputs onto the API and drops credentials", async () => {
  const api = jest.fn(async () => ({}));
  const tools = registry({ api });
  await tools.call("turns_list", { familyId: "fam" });
  expect(api).toHaveBeenCalledWith("GET", "/families/fam/turns", undefined);
  const add = tools.tools.find((tool) => tool.name === "member_add")!;
  expect(Object.keys(add.input.shape)).not.toEqual(expect.arrayContaining(["password"]));
  expect(Object.keys(add.input.shape)).not.toContain("username");
  expect((await tools.call("family_get", { familyId: "../keys" })).ok).toBe(false);
  expect((await tools.call("family_get", { familyId: ".." })).ok).toBe(false);
});

it("sends no cookies and surfaces API errors", async () => {
  const dispatch = jest.fn(async (request: Request) => {
    expect(request.headers.get("cookie")).toBeNull();
    return Response.json({ error: "Nope" }, { status: 403 });
  });
  await expect(apiCaller(dispatch)("POST", "/x", {})).rejects.toThrow("Nope");
});

it("never exposes raw field values", async () => {
  const api = jest.fn(async () => ({ field: secretField, nested: [{ valueCipher: "LEAKED", accessToken: "LEAKED" }] }));
  const tools = registry({ api });
  const profile = await tools.call("profile_get", { personId: "p" });
  expect(fields.visiblePerson).toHaveBeenCalledWith(actor, "p", null, { tokenize: true });
  expect(profile).toMatchObject({ ok: true, data: { bio: "Loves chess", favorites: [{ title: "Chess" }], interests: [{ name: "Reading" }] } });
  const created = await tools.call("field_create", { label: "a", value: "b" });
  expect(JSON.stringify([profile, created])).not.toContain("LEAKED");
});

it("downgrades browser sessions for direct tool calls", async () => {
  await registry({ actor: { ...actor, method: "session" } }).call("profile_get", { personId: "p" });
  expect(fields.visiblePerson).toHaveBeenLastCalledWith(actor, "p", null, { tokenize: true });
});

it("refuses secret resolution outside a browser session", async () => {
  const app = createApi({ authenticate: async () => actor, notes: {} as NotesService, fields });
  const response = await app.request("/api/v1/secrets/resolve", { method: "POST", body: JSON.stringify({ tokens: [] }) });
  expect(response.status).toBe(403);
});

it("limits children", async () => {
  const tools = registry({ child: true });
  expect((await tools.call("message_send", { conversationId: "c", body: "hi" })).ok).toBe(false);
  expect(tools.tools.every((tool) => CHILD_TOOLS.has(tool.name))).toBe(true);
  const profile = JSON.stringify(await tools.call("profile_get", { personId: "p" }));
  expect(profile).toContain("f1:n");
  expect(profile).not.toMatch(/f2:n|a@b\.c|555/);
});

it("requires approval for sensitive changes", () => {
  const find = (name: string) => registry().tools.find((tool) => tool.name === name)!;
  for (const name of ["meal_delete", "message_send", "member_update", "visibility_update", "connection_invite"]) {
    expect(needsApproval(find(name), {}, false)).toBe(true);
  }
  expect(needsApproval(find("field_update"), { visibility: "public" }, false)).toBe(true);
  expect(needsApproval(find("meal_create"), {}, false)).toBe(false);
  expect(needsApproval(find("meal_create"), {}, true)).toBe(true);
  expect(needsApproval(find("meals_overview"), {}, true)).toBe(false);
});

it("holds back pincodes and revealed secrets", () => {
  expect(unsafeChatMessage("123456")).toBeTruthy();
  expect(unsafeChatMessage("my pin is 123 456")).toBeTruthy();
  expect(unsafeChatMessage("it is Locker-42", ["locker-42"])).toBeTruthy();
  expect(unsafeChatMessage("Plan dinner for 6 on 2026-12-29")).toBeNull();
});
