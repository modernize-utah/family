import { oauthEndpoint, preflight } from "@/server/oauth/http";

export function POST(request: Request) {
  return oauthEndpoint(async (server) => server.register(await request.json().catch(() => null)), 201);
}

export const OPTIONS = preflight;
