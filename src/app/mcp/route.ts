import { handleMcp } from "@/server/mcp/handler";
import { preflight } from "@/server/oauth/http";

export const GET = handleMcp;
export const POST = handleMcp;
export const DELETE = handleMcp;
export const OPTIONS = preflight;
