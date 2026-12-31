import { apiError } from "@/server/api/errors";
import { createContactFormService } from "@/server/contacts-transfer/service";
import { hasDatabase } from "@/server/db/client";

const HEADERS = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" };
type Context = { params: Promise<{ token: string }> };

async function respond(run: () => Promise<object>) {
  if (!hasDatabase()) return Response.json({ error: "database is not configured" }, { status: 503, headers: HEADERS });
  try {
    return Response.json(await run(), { headers: HEADERS });
  } catch (error) {
    const mapped = apiError(error);
    if (!mapped) throw error;
    return Response.json(mapped.body, { status: mapped.status, headers: HEADERS });
  }
}

export async function GET(_request: Request, context: Context) {
  const { token } = await context.params;
  return respond(() => createContactFormService().get(token));
}

export async function POST(request: Request, context: Context) {
  const { token } = await context.params;
  const raw = await request.text();
  let body: unknown = null;
  try {
    if (raw.length <= 10_000) body = JSON.parse(raw);
  } catch {
    body = null;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "invalid request" }, { status: 400, headers: HEADERS });
  }
  return respond(() => createContactFormService().submit(token, body as Record<string, unknown>));
}
