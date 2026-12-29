import { aiCatalogService } from "@/server/ai/catalog-service";
import { readBody, withAgentSession } from "@/server/ai/route";

type Context = { params: Promise<{ id: string }> };

export function PATCH(request: Request, { params }: Context) {
  return withAgentSession(request, async (actor) => ({
    model: await aiCatalogService.update(actor, (await params).id, await readBody(request)),
  }));
}

export function DELETE(request: Request, { params }: Context) {
  return withAgentSession(request, async (actor) => {
    await aiCatalogService.remove(actor, (await params).id);
    return new Response(null, { status: 204 });
  });
}
