import { hasDatabase } from "@/server/db/client";
import { cleanupExpiredDrafts } from "@/server/db/contact-transfer-records";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!hasDatabase()) return Response.json({ error: "database is not configured" }, { status: 503 });
  return Response.json({ removed: await cleanupExpiredDrafts() });
}
