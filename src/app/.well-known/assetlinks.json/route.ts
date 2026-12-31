import { connection } from "next/server";
import { appLinkResponse, androidAssetLinks } from "@/server/mobile/app-links";

export async function GET() {
  await connection();
  return appLinkResponse(androidAssetLinks());
}
