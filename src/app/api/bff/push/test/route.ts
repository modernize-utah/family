import { withPushSession } from "@/server/push/route";
import { sendTestPush } from "@/server/push/service";

export function POST(request: Request) {
  return withPushSession(request, async (actor, sessionToken) => {
    const sent = await sendTestPush(actor, sessionToken, await request.json().catch(() => null));
    return sent
      ? new Response(null, { status: 204 })
      : Response.json({ error: "The test notification could not be sent" }, { status: 502 });
  });
}
