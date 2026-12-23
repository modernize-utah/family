import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { FAMILY_TABLES, TENANT_TABLES } from "@/server/tenancy/tables";

const migrations = path.join(process.cwd(), "prisma/migrations");
const sql = readdirSync(migrations)
  .sort()
  .filter((entry) => entry !== "migration_lock.toml")
  .map((entry) => readFileSync(path.join(migrations, entry, "migration.sql"), "utf8"))
  .join("\n");

describe("row level security migration", () => {
  it.each(TENANT_TABLES)("forces row level security on %s", (table) => {
    expect(sql).toContain(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
    expect(sql).toContain(`ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY`);
  });

  it("allows API key lookup only by hash", () => {
    expect(sql).toContain('CREATE POLICY "api_keys_lookup"');
    expect(sql).toContain("app.api_key_hash");
  });

  it.each(FAMILY_TABLES)("forces row level security on %s", (table) => {
    expect(sql).toContain(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
    expect(sql).toContain(`ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY`);
  });
});
