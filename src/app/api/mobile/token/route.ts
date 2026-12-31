import { mobileEndpoint } from "@/server/mobile/http";
import { formParams } from "@/server/oauth/http";

export function POST(request: Request) {
  return mobileEndpoint(async (server) => server.token(await formParams(request)));
}
