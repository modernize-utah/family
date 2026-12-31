import { createMemberInfoService } from "@/server/member-info/member-info-service";
import { publicInfoRoute } from "@/server/member-info/public-route";

export async function GET(_request: Request, context: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await context.params;
  return publicInfoRoute(() => createMemberInfoService().shareImage(token, id));
}
