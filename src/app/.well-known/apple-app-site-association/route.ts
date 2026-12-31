import { connection } from "next/server";
import { appLinkResponse, appleAppSiteAssociation } from "@/server/mobile/app-links";

export async function GET() {
  await connection();
  return appLinkResponse(appleAppSiteAssociation());
}
