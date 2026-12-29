import { aiCatalogService } from "@/server/ai/catalog-service";
import { withAgentSession } from "@/server/ai/route";

export function GET(request: Request) {
  return withAgentSession(request, (actor) => aiCatalogService.discovered(actor));
}
