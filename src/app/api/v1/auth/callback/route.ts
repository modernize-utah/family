import { NextRequest } from "next/server";
import { handlers } from "@/auth";
import { muAuthHandlerUrl } from "@/server/auth/mu-auth";

async function handle(request: NextRequest) {
  return handlers.GET(new NextRequest(muAuthHandlerUrl(request.url), request));
}

export const GET = handle;
export const POST = handle;
