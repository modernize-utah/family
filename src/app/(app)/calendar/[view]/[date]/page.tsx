import { Suspense } from "react";
import { redirect } from "next/navigation";
import { CalendarPanel } from "@/components/calendar-panel";
import { isCalendarView, parseDateKey } from "@/lib/calendar-view";

export const instant = false;

export default async function CalendarViewPage({
  params,
}: {
  params: Promise<{ view: string; date: string }>;
}) {
  const { view, date } = await params;
  if (!isCalendarView(view) || !parseDateKey(date)) {
    redirect("/calendar");
  }

  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading calendar…</p>}>
      <CalendarPanel view={view} date={date} />
    </Suspense>
  );
}
