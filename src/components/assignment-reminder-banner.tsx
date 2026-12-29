"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  useDismissReadyAlert,
  useDismissResponsibilityReminder,
  useReadyAlerts,
  useResponsibilityReminders,
} from "@/hooks/use-turns";

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

export function AssignmentReminderBanner() {
  const reminders = useResponsibilityReminders();
  const readyAlerts = useReadyAlerts();
  const dismiss = useDismissResponsibilityReminder();
  const dismissReady = useDismissReadyAlert();
  const items = reminders.data ?? [];
  const readyItems = readyAlerts.data ?? [];
  if (items.length === 0 && readyItems.length === 0) {
    return null;
  }

  return (
    <div className="border-b border-border bg-muted px-4 py-2">
      <div className="flex flex-col gap-2">
        {readyItems.map((alert) => {
          const label = alert.taskTitle
            ? `${firstName(alert.personName)} → ${alert.taskTitle}`
            : `${firstName(alert.personName)} → ${alert.title}`;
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
