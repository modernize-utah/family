import { Client } from "pg";
import sharp from "sharp";
import { createApi } from "@/server/api/create-api";
import type { Actor } from "@/server/auth/actor";
import { getPrisma } from "@/server/db/client";
import { memberInfoTools } from "@/server/mcp/member-info-tools";
import type { NotesService } from "@/server/notes/notes-service";
import { createUnlockGrant, unlockCookie } from "@/server/privacy/unlock";
import { createMemberInfoService, listPublicInfo } from "./member-info-service";

jest.mock("../email/secret-access-email", () => ({ sendSecretAccessEmail: jest.fn(async () => undefined) }));

// Opt in with MEMBER_INFO_TEST_DATABASE_URL pointing at a migrated local database.
const url = process.env.MEMBER_INFO_TEST_DATABASE_URL;
const local = Boolean(url) && ["127.0.0.1", "localhost"].includes(new URL(url!).hostname);
const describeDb = local ? describe : describe.skip;

const people = ["mom", "dad", "kid", "gran", "other"] as const;
type Who = (typeof people)[number];
const pid = (w: Who) => `person_infotest_${w}`;
const actor = (w: Who, method: Actor["method"] = "session"): Actor => ({ tenantId: "tenant_infotest", userId: `user_infotest_${w}`, method });
const unlock = (w: Who) => unlockCookie(createUnlockGrant(`user_infotest_${w}`, pid(w))).split(";")[0];
const FAMILY = "family_infotest";
const service = createMemberInfoService();

describeDb("member info against the database", () => {
  jest.setTimeout(30_000);
  const db = new Client({ connectionString: url });
  const cleanup = async () => {
    await db.query("DELETE FROM persons WHERE id LIKE 'person_infotest_%'");
    await db.query("DELETE FROM families WHERE id = $1", [FAMILY]);
    await db.query("DELETE FROM member_info_types WHERE created_by_person_id LIKE 'person_infotest_%'");
    await db.query("DELETE FROM users WHERE id LIKE 'user_infotest_%'");
  };
  const asUser = async (w: Who, sql: string) => {
    await db.query("BEGIN");
    try {
      await db.query("SELECT set_config('role', 'app_rls', true), set_config('app.user_id', $1, true)", [`user_infotest_${w}`]);
      return (await db.query(sql)).rows;
    } finally {
      await db.query("ROLLBACK");
    }
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    delete process.env.DATABASE_URL_POOLED;
    delete process.env.MEMBER_INFO_ENCRYPTION_KEYS;
    process.env.AUTH_SECRET = "test-secret";
    await db.connect();
    await cleanup();
    for (const w of people) {
      await db.query("INSERT INTO users (id, email) VALUES ($1, $2)", [`user_infotest_${w}`, `${w}@infotest.example`]);
      await db.query(
        "INSERT INTO persons (id, user_id, email, slug, given_name, display_name, updated_at) VALUES ($1, $2, $3, $4, $5, $5, NOW())",
        [pid(w), `user_infotest_${w}`, `${w}@infotest.example`, `infotest-${w}`, w],
      );
    }
    await db.query("INSERT INTO families (id, name, slug, created_by_user_id, updated_at) VALUES ($1, 'Test', 'infotest', 'user_infotest_mom', NOW())", [FAMILY]);
    for (const [w, kinship, role] of [["mom", "mother", "owner"], ["dad", "spouse", "editor"], ["kid", "child", "viewer"]] as const) {
      await db.query("INSERT INTO family_memberships (id, family_id, person_id, kinship, access_role, updated_at) VALUES ($1, $2, $3, $4, $5, NOW())", [`fm_infotest_${w}`, FAMILY, pid(w), kinship, role]);
    }
    await db.query("INSERT INTO extended_family_contacts (id, family_id, person_id, emergency_priority, updated_at) VALUES ('efc_infotest', $1, $2, 'primary', NOW())", [FAMILY, pid("gran")]);
  });

  afterAll(async () => {
    await cleanup();
    await db.end();
    await getPrisma().$disconnect();
  });

  it("encrypts contents and guards secure values", async () => {
    const { entry } = await service.create(actor("mom"), { typeKey: "insurance", name: "Acme Health", values: { coverage: "health", member_id: "XYZ-998877" } });
    expect(entry.secureFields).toEqual(["member_id"]);
    expect(JSON.stringify(entry)).not.toContain("998877");
    const raw = JSON.stringify((await db.query("SELECT * FROM member_info_entries WHERE id = $1", [entry.id])).rows);
    expect(raw).not.toMatch(/Acme|998877|"health"/);

    await expect(service.reveal(actor("dad"), entry.id, null)).rejects.toThrow(/pincode/);
    await expect(service.reveal(actor("dad", "jwt"), entry.id, unlock("dad"))).rejects.toThrow();
    expect((await service.reveal(actor("dad"), entry.id, unlock("dad"))).values).toEqual({ member_id: "XYZ-998877" });
    await expect(service.update(actor("mom"), entry.id, { values: { member_id: "new" } })).rejects.toThrow(/pincode/);
    await expect(service.update(actor("mom"), entry.id, { visibility: "public" })).rejects.toThrow(/public/);
  });

  it("keeps secure values away from tools", async () => {
    const tools = new Map(memberInfoTools(actor("mom"), service).map((t) => [t.name, t]));
    const call = (name: string, input: object) => tools.get(name)!.run(tools.get(name)!.input.parse(input), {} as never);
    const listed = await call("info_entries_list", {});
    expect(JSON.stringify(listed)).not.toContain("998877");
    const id = (listed.entries as Array<{ id: string }>)[0].id;
    await expect(call("info_entry_update", { entryId: id, values: { member_id: "x" } })).rejects.toThrow(/secure/);
    await call("info_entry_update", { entryId: id, values: { plan_name: "Gold" } });
    expect((await service.reveal(actor("mom"), id, unlock("mom"))).values.member_id).toBe("XYZ-998877");
    await expect(call("info_entry_delete", { entryId: id })).rejects.toThrow();
    await expect(service.list(actor("kid", "jwt"))).rejects.toThrow();

    const draft = await call("info_type_draft", { label: "5K race", category: "activities", fields: [{ key: "finish", label: "Finish", type: "duration" }] });
    expect(draft).toMatchObject({ saved: false, canCreate: true, definition: { key: "type_5k_race", version: 1 } });

    const app = createApi({ authenticate: async () => actor("mom", "jwt"), notes: {} as NotesService, memberInfo: service });
    expect((await app.request(`/api/v1/info/entries/${id}/reveal`, { method: "POST" })).status).toBe(403);
  });

  it("applies family permissions", async () => {
    const { entry: own } = await service.create(actor("kid"), { typeKey: "general", name: "Diary", visibility: "private" });
    expect((await service.get(actor("dad"), own.id)).canEdit).toBe(true);
    const { entry: locked } = await service.create(actor("mom"), { personId: pid("kid"), typeKey: "medication", name: "Inhaler", values: { dosage: "2 puffs" }, memberCanEdit: false });
    expect((await service.get(actor("kid"), locked.id)).canEdit).toBe(false);
    await expect(service.update(actor("kid"), locked.id, { name: "x" })).rejects.toThrow();
    expect(await asUser("kid", `UPDATE member_info_entries SET member_can_edit = true WHERE id = '${locked.id}' RETURNING id`)).toEqual([]);

    const { entry: mine } = await service.create(actor("dad"), { typeKey: "bank", name: "Credit union" });
    await expect(service.get(actor("mom"), mine.id)).rejects.toThrow();
    expect(await asUser("mom", `SELECT id FROM member_info_entries WHERE id = '${mine.id}'`)).toEqual([]);
    const { entry: forDad } = await service.create(actor("mom"), { personId: pid("dad"), typeKey: "work", name: "Shop", visibility: "private" });
    expect((await service.get(actor("mom"), forDad.id)).canManage).toBe(true);

    const shared = await service.sharedWithMe(actor("gran"));
    expect(shared.flatMap((g) => g.entries.map((e) => e.name)).sort()).toEqual(["Acme Health", "Inhaler"]);
    await expect(service.get(actor("other"), locked.id)).rejects.toThrow();
    expect(await asUser("other", "SELECT id FROM member_info_entries")).toEqual([]);
  });

  it("versions types and entries", async () => {
    const def = { label: "Race", category: "activities", fields: [{ key: "pace", label: "Pace", type: "text" }, { key: "place", label: "Place", type: "number" }] };
    await expect(service.createType(actor("kid"), def)).rejects.toThrow();
    const type = await service.createType(actor("mom"), def);
    const { entry } = await service.create(actor("kid"), { typeKey: type.key, name: "Turkey Trot", values: { pace: "9", place: 3 }, visibility: "public" });
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#f00" } }).png().toBuffer();
    await service.setImage(actor("kid"), entry.id, new File([new Uint8Array(png)], "a.png"), null);
    expect((await listPublicInfo("infotest-kid"))[0].name).toBe("Turkey Trot");

    await expect(service.createTypeVersion(actor("mom"), type.key, { ...def, fields: def.fields.slice(1) })).rejects.toThrow(/removed/);
    await service.createTypeVersion(actor("mom"), type.key, { ...def, fields: [{ ...def.fields[0], deprecated: { inVersion: 2 } }, def.fields[1], { key: "time", label: "Time", type: "duration" }] });
    expect(await asUser("mom", "UPDATE member_info_type_versions SET version = 9 RETURNING id")).toEqual([]);

    const { entry: same } = await service.update(actor("kid"), entry.id, { values: { place: 2 } });
    expect(same).toMatchObject({ id: entry.id, latestVersion: 2 });
    const { entry: next } = await service.update(actor("kid"), entry.id, { schemaVersion: 2, values: { time: "30:00" } });
    expect(next.id).not.toBe(entry.id);
    expect(next).toMatchObject({ lineageId: entry.lineageId, schemaVersion: 2, hasImage: true, values: { place: 2, time: 1800 } });
    expect((await service.history(actor("kid"), next.id))[0].values.pace).toBe("9");
    expect((await service.image(actor("gran"), next.id)).headers.get("content-type")).toBe("image/webp");
    await expect(service.update(actor("kid"), next.id, { schemaVersion: 1 })).rejects.toThrow();
    await service.remove(actor("kid"), next.id);
    expect((await db.query("SELECT 1 FROM member_info_entries WHERE lineage_id = $1", [next.lineageId])).rowCount).toBe(0);
    expect((await db.query("SELECT 1 FROM member_info_images WHERE lineage_id = $1", [next.lineageId])).rowCount).toBe(0);
  });

  it("shares through expiring links", async () => {
    const [ins] = (await service.list(actor("mom"), { typeKey: "insurance" })).entries;
    const plain = await service.createShare(actor("mom"), { label: "Sitter", lineageIds: [ins.lineageId] }, null);
    const token = plain.path.split("/").pop()!;
    const view = await service.viewShare(token);
    expect(view.groups[0].entries.map((e) => e.name)).toEqual(["Acme Health"]);
    expect(view.groups[0].entries[0].secureFields).toEqual([]);
    await expect(service.revealShare(token, "whatever")).rejects.toThrow();
    await expect(service.createShare(actor("dad"), { label: "x", lineageIds: [ins.lineageId] }, null)).rejects.toThrow();

    const input = { label: "Grandma", lineageIds: [ins.lineageId], includeSecure: true, accessCode: "open-sesame" };
    await expect(service.createShare(actor("mom"), input, null)).rejects.toThrow(/pincode/);
    const secure = (await service.createShare(actor("mom"), input, unlock("mom"))).path.split("/").pop()!;
    expect((await service.revealShare(secure, "open-sesame"))[ins.id].values.member_id).toBe("XYZ-998877");
    for (let i = 0; i < 5; i++) await expect(service.revealShare(secure, "wrong")).rejects.toThrow(/incorrect/);
    await expect(service.revealShare(secure, "open-sesame")).rejects.toThrow(/Too many/);

    await service.revokeShare(actor("mom"), plain.share.id);
    await expect(service.viewShare(token)).rejects.toThrow(/expired/);
    await db.query("UPDATE member_info_shares SET expires_at = NOW() - INTERVAL '2 days' WHERE created_by_person_id = $1", [pid("mom")]);
    await expect(service.viewShare(secure)).rejects.toThrow(/expired/);
  });

  it("cuts off the former family when someone leaves", async () => {
    const [meds] = (await service.list(actor("mom"), { personId: pid("kid"), typeKey: "medication" })).entries;
    const token = (await service.createShare(actor("mom"), { label: "Camp", lineageIds: [meds.lineageId] }, null)).path.split("/").pop()!;
    await db.query("DELETE FROM family_memberships WHERE person_id = $1", [pid("kid")]);
    await expect(service.get(actor("mom"), meds.id)).rejects.toThrow();
    expect((await service.get(actor("kid"), meds.id)).canEdit).toBe(true);
    expect((await service.viewShare(token)).groups).toEqual([]);
  });
});
