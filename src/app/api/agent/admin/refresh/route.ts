import { aiCatalogService } from "@/server/ai/catalog-service";
import { withAgentSession } from "@/server/ai/route";

export const maxDuration = 120;

export function POST(request: Request) {
  return withAgentSession(request, (actor) => aiCatalogService.refresh(actor));
}
