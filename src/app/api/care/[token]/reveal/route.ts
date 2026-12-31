import { createMemberInfoService } from "@/server/member-info/member-info-service";
import { publicInfoRoute } from "@/server/member-info/public-route";

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const body = (await request.json().catch(() => null)) as { code?: unknown } | null;
  return publicInfoRoute(async () => ({ revealed: await createMemberInfoService().revealShare(token, typeof body?.code === "string" ? body.code : "") }));
}
