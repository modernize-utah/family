import { config as loadEnv } from "dotenv";
import { issueApiKey } from "../src/server/db/records";
import { assertTenantId } from "../src/server/tenancy/tenant-id";

loadEnv();
loadEnv({ path: ".env.local", override: true });

const tenantId = process.argv[2];
const name = process.argv[3] ?? "external";

if (!tenantId) {
  console.error("Usage: tsx scripts/create-api-key.ts <tenantId> [name]");
  process.exit(1);
}

assertTenantId(tenantId);

issueApiKey(tenantId, name)
  .then((key) => {
    console.log(`prefix=${key.prefix}`);
    console.log(`token=${key.token}`);
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
