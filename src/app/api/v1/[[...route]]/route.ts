import { createApi } from "@/server/api/create-api";
import { authenticateProduction, getNotesService } from "@/server/composition";

async function handle(request: Request) {
  const actor = await authenticateProduction(request);
  if (actor === "unavailable") {
    return Response.json({ error: "database is not configured" }, { status: 503 });
  }

  const app = createApi({
    authenticate: async () => actor,
    notes: getNotesService(),
  });
  return app.fetch(request);
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
