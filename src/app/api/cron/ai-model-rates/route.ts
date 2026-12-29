import { syncAiModelCatalog } from "@/server/ai/catalog-service";
import { hasDatabase } from "@/server/db/client";

export const maxDuration = 120;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!hasDatabase()) {
    return Response.json({ error: "database is not configured" }, { status: 503 });
  }
  try {
    return Response.json(await syncAiModelCatalog());
  } catch (error) {
    console.error("AI rate refresh failed", error);
    return Response.json({ error: "rate refresh failed" }, { status: 502 });
  }
}
