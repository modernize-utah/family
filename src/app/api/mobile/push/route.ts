import { mobilePushStatus, registerMobilePush, removeMobilePush, withMobilePush } from "@/server/push/mobile";

export const GET = (request: Request) => withMobilePush(request, mobilePushStatus);
export const POST = (request: Request) =>
  withMobilePush(request, async (caller) => registerMobilePush(caller, await request.json().catch(() => null)));
export const DELETE = (request: Request) => withMobilePush(request, removeMobilePush);
