import { apiError } from "@/server/api/errors";
import { hasDatabase } from "@/server/db/client";
import { requestIp } from "@/server/games/cookies";
import { lookupGameByCode } from "@/server/games/join-lookup";

const HEADERS = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

export async function GET(request: Request, context: { params: Promise<{ code: string }> }) {
  if (!hasDatabase()) {
    return Response.json({ error: "database is not configured" }, { status: 503, headers: HEADERS });
  }
  const { code } = await context.params;
  try {
    const found = await lookupGameByCode(code, requestIp(request));
    return Response.json(found, { headers: HEADERS });
  } catch (error) {
    const mapped = apiError(error);
    if (!mapped) {
      throw error;
    }
    return Response.json(mapped.body, { status: mapped.status, headers: HEADERS });
  }
}
