import { withAgentSession } from "@/server/ai/route";
import { readAgentAttachment, removeAgentAttachment } from "@/server/ai/service";

type Context = { params: Promise<{ id: string }> };

export function GET(request: Request, { params }: Context) {
  return withAgentSession(request, async (actor) => readAgentAttachment(actor, (await params).id));
}

export function DELETE(request: Request, { params }: Context) {
  return withAgentSession(request, async (actor) => removeAgentAttachment(actor, (await params).id));
}
