"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { mealRequestSummary } from "@/components/meal-requests";
import { Button } from "@/components/ui/button";
import {
  useDismissReadyAlert,
  useDismissResponsibilityReminder,
  useReadyAlerts,
  useResponsibilityReminders,
} from "@/hooks/use-turns";
import { useCloseMealRequest, useMyMealRequests } from "@/hooks/use-meals";

export function AssignmentReminderBanner() {
  const reminders = useResponsibilityReminders();
  const readyAlerts = useReadyAlerts();
  const dismiss = useDismissResponsibilityReminder();
  const dismissReady = useDismissReadyAlert();
  const items = reminders.data ?? [];
  const readyItems = readyAlerts.data ?? [];
  const pathname = usePathname();
  const mealRequests = useMyMealRequests();
  const closeMealRequest = useCloseMealRequest();
  // The Meals page shows these requests itself.
  const mealItems = pathname === "/meals" ? [] : (mealRequests.data ?? []);
  if (items.length === 0 && readyItems.length === 0 && mealItems.length === 0) {
    return null;
  }

  return (
    <div className="border-b border-border bg-muted px-4 py-2">
      <div className="flex flex-col gap-2">
        {mealItems.map((request) => {
          const href = `/meals?request=${encodeURIComponent(request.id)}`;
          return (
            <div key={request.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <p>
                <Link className="font-medium underline-offset-2 hover:underline" href={href}>
                  {mealRequestSummary(request)}
                </Link>
              </p>
              <div className="flex gap-2">
                <Button asChild size="sm">
                  <Link href={href}>Suggest a meal</Link>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={closeMealRequest.isPending}
                  onClick={() =>
                    closeMealRequest.mutate({ familyId: request.familyId, requestId: request.id, action: "decline" })
                  }
                >
                  Decline
                </Button>
              </div>
            </div>
          );
        })}
        {readyItems.map((alert) => {
          const label = alert.taskTitle
            ? `${alert.personName} → ${alert.taskTitle}`
            : `${alert.personName} → ${alert.title}`;
          return (
            <div key={alert.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <p>
                Ready for check:{" "}
                <Link
                  className="font-medium underline-offset-2 hover:underline"
                  href={`/responsibilities/${alert.turnSlug}`}
                >
                  {label}
                </Link>
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={dismissReady.isPending}
                onClick={() =>
                  void dismissReady.mutateAsync({
                    familyId: alert.familySlug || alert.familyId,
                    turnSlug: alert.turnSlug,
                    taskId: alert.taskId,
                    personId: alert.personId,
                  })
                }
              >
                Dismiss alert
              </Button>
            </div>
          );
        })}
        {items.map((responsibility) => (
          <div key={responsibility.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p>
              Reminder:{" "}
              <Link
                className="font-medium underline-offset-2 hover:underline"
                href={`/responsibilities/${responsibility.slug}`}
              >
                {responsibility.title}
              </Link>
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={dismiss.isPending}
              onClick={() =>
                void dismiss.mutateAsync({
                  familyId: responsibility.familySlug || responsibility.familyId,
                  turnSlug: responsibility.slug,
                })
              }
            >
              Dismiss alert
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
