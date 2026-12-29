import { withPushSession } from "@/server/push/route";
import { pushStatus, registerPushDevice, removePushDevice } from "@/server/push/service";

export function GET(request: Request) {
  return withPushSession(request, (actor) =>
    Response.json(pushStatus(actor), { headers: { "Cache-Control": "no-store" } }),
  );
}

export function POST(request: Request) {
  return withPushSession(request, async (actor, sessionToken) => {
    await registerPushDevice(actor, sessionToken, await request.json().catch(() => null));
    return new Response(null, { status: 204 });
  });
}

export function DELETE(request: Request) {
  return withPushSession(request, async (actor) => {
    await removePushDevice(actor, await request.json().catch(() => null));
    return new Response(null, { status: 204 });
  });
}
