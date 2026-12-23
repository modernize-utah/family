import { config as loadEnv } from "dotenv";
import { ensureTenant } from "../src/server/db/records";

loadEnv();
loadEnv({ path: ".env.local", override: true });

async function main() {
  if (!process.env.DATABASE_URL) {
    console.log("DATABASE_URL is not set. Skipping seed.");
    return;
  }

  const id = await ensureTenant({
    slug: "demo",
    name: "Demo",
  });
  console.log(`Demo tenant ready: ${id}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
