import { createApiForActor, fetchApiAs } from "@/server/api/app";
import { authenticateProduction } from "@/server/composition";

async function handle(request: Request) {
  const actor = await authenticateProduction(request);
  if (actor === "unavailable") {
    return Response.json({ error: "database is not configured" }, { status: 503 });
  }
  return actor ? fetchApiAs(actor, request) : createApiForActor(null).fetch(request);
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
