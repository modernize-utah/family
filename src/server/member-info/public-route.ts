import { apiError } from "@/server/api/errors";
import { hasDatabase } from "@/server/db/client";

export const PRIVATE_HEADERS = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" };

export async function publicInfoRoute(run: () => Promise<Response | object>): Promise<Response> {
  if (!hasDatabase()) return Response.json({ error: "database is not configured" }, { status: 503 });
  try {
    const result = await run();
    return result instanceof Response ? result : Response.json(result, { headers: PRIVATE_HEADERS });
  } catch (error) {
    const mapped = apiError(error);
    if (!mapped) throw error;
    return Response.json(mapped.body, { status: mapped.status, headers: PRIVATE_HEADERS });
  }
}
