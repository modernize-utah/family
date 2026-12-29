import { formParams, oauthEndpoint, preflight } from "@/server/oauth/http";

export function POST(request: Request) {
  return oauthEndpoint(async (server) => server.token(await formParams(request)));
}

export const OPTIONS = preflight;
