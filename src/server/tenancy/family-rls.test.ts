import { Client } from "pg";

const databaseUrl = process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL;
const describeDb = databaseUrl ? describe : describe.skip;

async function withClient<T>(run: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

async function asUser<T>(client: Client, userId: string, run: () => Promise<T>): Promise<T> {
  await client.query("BEGIN");
  try {
    await client.query(`
      SELECT CASE
        WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls')
        THEN set_config('role', 'app_rls', true)
        ELSE current_user
      END
    `);
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    return await run();
  } finally {
    await client.query("ROLLBACK");
  }
}

describeDb("family row level security", () => {
  const ownerId = "user_rls_owner";
  const strangerId = "user_rls_stranger";
  const personId = "person_rls_owner";
  const familyId = "family_rls_hidden";

  beforeAll(async () => {
    await withClient(async (client) => {
      await client.query("DELETE FROM family_memberships WHERE family_id = $1", [familyId]);
      await client.query("DELETE FROM families WHERE id = $1", [familyId]);
      await client.query("DELETE FROM persons WHERE id = $1", [personId]);
      await client.query("DELETE FROM users WHERE id = ANY($1::text[])", [[ownerId, strangerId]]);
      await client.query("INSERT INTO users (id, email) VALUES ($1, $2), ($3, $4)", [
        ownerId,
        "rls-owner@example.com",
        strangerId,
        "rls-stranger@example.com",
      ]);
      await client.query(
        `INSERT INTO persons (id, user_id, email, slug, given_name, family_name, display_name, created_by_user_id, updated_at)
         VALUES ($1, $2, $3, 'owner-rls', 'Owner', 'Rls', 'Owner Rls', $2, NOW())`,
        [personId, ownerId, "rls-owner@example.com"],
      );
      await client.query(
        `INSERT INTO families (id, name, slug, description, created_by_user_id, updated_at)
         VALUES ($1, 'Hidden', 'hidden-rls', '', $2, NOW())`,
        [familyId, ownerId],
      );
      await client.query(
        `INSERT INTO family_memberships (id, family_id, person_id, kinship, access_role, updated_at)
         VALUES ('fmem_rls_owner', $1, $2, 'mother', 'owner', NOW())`,
        [familyId, personId],
      );
    });
  });

  afterAll(async () => {
    await withClient(async (client) => {
      await client.query("DELETE FROM family_memberships WHERE family_id = $1", [familyId]);
      await client.query("DELETE FROM families WHERE id = $1", [familyId]);
      await client.query("DELETE FROM persons WHERE id = $1", [personId]);
      await client.query("DELETE FROM users WHERE id = ANY($1::text[])", [[ownerId, strangerId]]);
    });
  });

  it("lets a member read their family", async () => {
    await withClient(async (client) => {
      const rows = await asUser(client, ownerId, async () => {
        const result = await client.query("SELECT id FROM families WHERE id = $1", [familyId]);
        return result.rows;
      });
      expect(rows).toEqual([{ id: familyId }]);
    });
  });

  it("hides a family from a user who does not belong to it", async () => {
    await withClient(async (client) => {
      const rows = await asUser(client, strangerId, async () => {
        const result = await client.query("SELECT id FROM families WHERE id = $1", [familyId]);
        return result.rows;
      });
      expect(rows).toEqual([]);
    });
  });
});
