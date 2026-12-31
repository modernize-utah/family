import { createMemberInfoService } from "@/server/member-info/member-info-service";
import { publicInfoRoute } from "@/server/member-info/public-route";

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  return publicInfoRoute(() => createMemberInfoService().viewShare(token));
}
