import { testMobilePush, withMobilePush } from "@/server/push/mobile";

export const POST = (request: Request) => withMobilePush(request, testMobilePush);
