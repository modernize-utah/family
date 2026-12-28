import { createCalendarService } from "@/server/calendar/calendar-service";
import { hasDatabase } from "@/server/db/client";

export async function POST(request: Request) {
  if (!hasDatabase()) {
    return Response.json({ error: "database is not configured" }, { status: 503 });
  }
  const channelId = request.headers.get("x-goog-channel-id");
  const channelToken = request.headers.get("x-goog-channel-token");
  const resourceState = request.headers.get("x-goog-resource-state");
  if (!channelId) {
    return Response.json({ error: "invalid request" }, { status: 400 });
  }
  if (resourceState === "sync") {
    return Response.json({ ok: true });
  }
  try {
    await createCalendarService().handleWatch(channelId, channelToken);
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "sync failed" }, { status: 500 });
  }
}
