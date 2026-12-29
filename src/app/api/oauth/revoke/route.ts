import { formParams, oauthEndpoint, preflight } from "@/server/oauth/http";

export function POST(request: Request) {
  return oauthEndpoint(async (server) => server.revoke((await formParams(request)).get("token") ?? ""));
}

export const OPTIONS = preflight;
