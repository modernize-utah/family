import { isResponse, requireSessionActor } from "@/server/auth/require-session";
import { getNotesService } from "@/server/composition";
import { ValidationError } from "@/server/tenancy/errors";

export async function GET() {
  const actor = await requireSessionActor();
  if (isResponse(actor)) {
    return actor;
  }
  const notes = await getNotesService().list(actor);
  return Response.json({ notes });
}

export async function POST(request: Request) {
  const actor = await requireSessionActor();
  if (isResponse(actor)) {
    return actor;
  }
  const body = (await request.json().catch(() => null)) as { title?: string; body?: string } | null;
  if (!body || typeof body.title !== "string") {
    return Response.json({ error: "invalid request" }, { status: 400 });
  }
  try {
    const note = await getNotesService().create(actor, {
      title: body.title,
      body: typeof body.body === "string" ? body.body : "",
    });
    return Response.json({ note }, { status: 201 });
  } catch (error) {
    if (error instanceof ValidationError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}
