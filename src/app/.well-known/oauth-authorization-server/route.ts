import { connection } from "next/server";
import { oauthEndpoint, preflight } from "@/server/oauth/http";

export async function GET() {
  await connection();
  return oauthEndpoint(async (server) => server.authorizationServerMetadata());
}

export const OPTIONS = preflight;
