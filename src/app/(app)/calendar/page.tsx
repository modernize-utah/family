import { Suspense } from "react";
import { CalendarPanel } from "@/components/calendar-panel";

export const instant = false;

export default function CalendarPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading calendar…</p>}>
      <CalendarPanel />
    </Suspense>
  );
}
