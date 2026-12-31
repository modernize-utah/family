import { Client } from "pg";
import type { Actor } from "@/server/auth/actor";
import { getPrisma } from "@/server/db/client";
import { listVisibilities } from "@/server/db/privacy-records";
import { sendFamilyInviteEmail } from "@/server/email/invite-email";
import { createFieldsService } from "@/server/privacy/fields-service";
import { KINSHIPS, PARENT_KINSHIPS } from "./constants";
import { createFamilyService } from "./family-service";

jest.mock("../email/invite-email", () => ({ sendFamilyInviteEmail: jest.fn(async () => undefined) }));

// Opt in with MEMBER_INFO_TEST_DATABASE_URL pointing at a migrated local database.
const url = process.env.MEMBER_INFO_TEST_DATABASE_URL;
const local = Boolean(url) && ["127.0.0.1", "localhost"].includes(new URL(url!).hostname);
const describeDb = local ? describe : describe.skip;

const FAMILY = "family_addtest";
const LAST_NAME = "Addtest";
const uid = (w: string) => `user_addtest_${w}`;
const pid = (w: string) => `person_addtest_${w}`;
const email = (w: string) => `${w}@addtest.example`;
const actor = (w: string): Actor => ({ tenantId: "tenant_addtest", userId: uid(w), method: "session" });
const families = createFamilyService();
const fields = createFieldsService();

describeDb("adding family members against the database", () => {
  jest.setTimeout(30_000);
  const db = new Client({ connectionString: url });
  const cleanup = async () => {
    await db.query("DELETE FROM families WHERE id = $1", [FAMILY]);
    await db.query("DELETE FROM persons WHERE family_name = $1", [LAST_NAME]);
    await db.query("DELETE FROM users WHERE id LIKE 'user_addtest_%'");
  };
  const count = async (sql: string, ...values: unknown[]) => (await db.query(sql, values)).rowCount;
  const setOwner = (kinship: string, role = "owner") =>
    db.query("UPDATE family_memberships SET kinship = $1, access_role = $2 WHERE person_id = $3", [kinship, role, pid("owner")]);
  const add = (givenName: string, kinship: string, withEmail?: string) =>
    families.addMember(actor("owner"), FAMILY, { givenName, familyName: LAST_NAME, kinship, email: withEmail });

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    delete process.env.DATABASE_URL_POOLED;
    delete process.env.FIELD_ENCRYPTION_KEY;
    process.env.AUTH_SECRET = "test-secret";
    await db.connect();
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    await cleanup();
    for (const w of ["owner", "claimed"]) {
      await db.query("INSERT INTO users (id, email) VALUES ($1, $2)", [uid(w), email(w)]);
      await db.query(
        "INSERT INTO persons (id, user_id, email, slug, given_name, family_name, display_name, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $5, NOW())",
        [pid(w), uid(w), email(w), `addtest-${w}`, w, LAST_NAME],
      );
    }
    await db.query("INSERT INTO families (id, name, slug, created_by_user_id, updated_at) VALUES ($1, 'Test', 'addtest', $2, NOW())", [FAMILY, uid("owner")]);
    await db.query(
      "INSERT INTO family_memberships (id, family_id, person_id, kinship, access_role, updated_at) VALUES ('fm_addtest_owner', $1, $2, 'other', 'owner', NOW())",
      [FAMILY, pid("owner")],
    );
  });

  afterAll(async () => {
    await cleanup();
    await db.end();
    await getPrisma().$disconnect();
  });

  it.each([...PARENT_KINSHIPS])("adds children and partners as %s", async (kinship) => {
    await setOwner(kinship);
    const template = await fields.createFamilyTemplate(actor("owner"), FAMILY, { label: "Shoe size" });

    const child = await add("Kid", "child", email("kid"));
    expect(sendFamilyInviteEmail).toHaveBeenCalledWith(expect.objectContaining({ to: email("kid") }));
    expect(await count("SELECT 1 FROM relationships WHERE from_person_id = $1 AND to_person_id = $2", pid("owner"), child.personId)).toBe(1);

    const { rows } = await db.query("SELECT id FROM custom_fields WHERE person_id = $1 AND template_id = $2", [child.personId, template.id]);
    expect(rows).toHaveLength(1);
    expect((await fields.setChildFieldValue(actor("owner"), child.personId, rows[0].id, "7", null))?.valueText).toBe("7");

    const partner = await add("Partner", "spouse", email("partner"));
    expect(await count("SELECT 1 FROM family_invites WHERE person_id = $1", partner.personId)).toBe(1);
    expect(await listVisibilities(uid("owner"), partner.personId)).toMatchObject({ displayName: "public", phone: "immediate" });
  });

  it.each(["child", "partner"])("adds an existing account as %s without changing their settings", async (kinship) => {
    await db.query(
      "INSERT INTO person_field_visibilities (id, person_id, field_key, visibility, updated_at) VALUES ('pfv_addtest', $1, 'phone', 'private', NOW())",
      [pid("claimed")],
    );
    const member = await add("claimed", kinship, email("claimed"));
    expect(member.personId).toBe(pid("claimed"));
    expect(await count("SELECT 1 FROM conversation_members WHERE person_id = $1", pid("claimed"))).toBe(1);
    expect((await listVisibilities(uid("owner"), pid("claimed"))).phone).toBe("private");
    expect(await fields.saveVisibility(actor("claimed"), { bio: "public" })).toMatchObject({ phone: "private", bio: "public" });
  });

  it("keeps the database parent rules in step with the app", async () => {
    const child = await add("Kid", "son");
    const rules = async () => {
      await db.query("BEGIN");
      try {
        await db.query("SELECT set_config('role', 'app_rls', true), set_config('app.user_id', $1, true)", [uid("owner")]);
        const { rows } = await db.query(
          "SELECT app_parent_of_child($1) AS parent, app_parent_manages_unclaimed_child($1) AS manages, app_parent_editor_in_family($2) AS editor",
          [child.personId, FAMILY],
        );
        return rows[0];
      } finally {
        await db.query("ROLLBACK");
      }
    };
    for (const kinship of KINSHIPS) {
      await setOwner(kinship, "editor");
      const allowed = PARENT_KINSHIPS.has(kinship);
      expect({ kinship, ...(await rules()) }).toEqual({ kinship, parent: allowed, manages: allowed, editor: allowed });
    }
    await setOwner("other", "viewer");
    expect(await rules()).toEqual({ parent: false, manages: false, editor: false });
  });
});
