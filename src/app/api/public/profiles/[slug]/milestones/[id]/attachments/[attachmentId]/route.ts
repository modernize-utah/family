import { publicInfoRoute } from "@/server/member-info/public-route";
import { createMilestonesService } from "@/server/milestones/milestones-service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string; id: string; attachmentId: string }> },
) {
  const { slug, id, attachmentId } = await context.params;
  return publicInfoRoute(() => createMilestonesService().readPublicAttachment(slug, id, attachmentId));
}
