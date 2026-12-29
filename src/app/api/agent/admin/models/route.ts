import { aiCatalogService } from "@/server/ai/catalog-service";
import { readBody, withAgentSession } from "@/server/ai/route";

export function GET(request: Request) {
  return withAgentSession(request, (actor) => aiCatalogService.list(actor));
}

export function POST(request: Request) {
  return withAgentSession(request, async (actor) =>
    Response.json({ model: await aiCatalogService.create(actor, await readBody(request)) }, { status: 201 }),
  );
}
