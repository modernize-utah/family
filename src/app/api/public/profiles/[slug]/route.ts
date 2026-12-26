import { getFieldsService } from "@/server/composition";
import { apiError } from "@/server/api/errors";
import { hasDatabase } from "@/server/db/client";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  if (!hasDatabase()) {
    return Response.json({ error: "database is not configured" }, { status: 503 });
  }
  const { slug } = await context.params;
  try {
    return Response.json({ profile: await getFieldsService().publicProfile(slug) });
  } catch (error) {
    const mapped = apiError(error);
    if (mapped) {
      return Response.json(mapped.body, { status: mapped.status });
    }
    throw error;
  }
}
