import { listChildControls, setChildControl } from "@/server/ai/access";
import { configuredProviders } from "@/server/ai/config";
import { jsonError, readBody, withAgentSession } from "@/server/ai/route";

export function GET(request: Request) {
  return withAgentSession(request, async (actor) => ({
    children: configuredProviders().length ? await listChildControls(actor) : [],
  }));
}

export function PUT(request: Request) {
  return withAgentSession(request, async (actor) => {
    const body = (await readBody(request)) as { personId?: unknown; chatEnabled?: unknown } | null;
    if (typeof body?.personId !== "string" || typeof body.chatEnabled !== "boolean") {
      return jsonError("invalid request", 400);
    }
    await setChildControl(actor, body.personId, body.chatEnabled);
    return { ok: true };
  });
}
