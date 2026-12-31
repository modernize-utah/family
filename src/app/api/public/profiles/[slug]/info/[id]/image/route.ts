import { publicInfoImage } from "@/server/member-info/member-info-service";
import { publicInfoRoute } from "@/server/member-info/public-route";

export async function GET(_request: Request, context: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await context.params;
  return publicInfoRoute(() => publicInfoImage(slug, id));
}
