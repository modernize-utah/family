import { createAssignmentService } from "@/server/assignments/assignment-service";
import { hasDatabase } from "@/server/db/client";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!hasDatabase()) {
    return Response.json({ error: "database is not configured" }, { status: 503 });
  }
  const fired = await createAssignmentService().fireDueReminders();
  return Response.json({ fired });
}
