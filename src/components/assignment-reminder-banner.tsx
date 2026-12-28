"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useDismissResponsibilityReminder, useResponsibilityReminders } from "@/hooks/use-turns";

export function AssignmentReminderBanner() {
  const reminders = useResponsibilityReminders();
  const dismiss = useDismissResponsibilityReminder();
  const items = reminders.data ?? [];
  if (items.length === 0) {
    return null;
  }

  return (
    <div className="border-b border-border bg-muted px-4 py-2">
      <div className="flex flex-col gap-2">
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
