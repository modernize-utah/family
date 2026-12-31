import { handleContactsCallback } from "@/server/contacts-transfer/callback";

export const maxDuration = 120;

export function GET(request: Request) {
  return handleContactsCallback("microsoft", request);
}
