"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useAssignmentReminders, useDismissAssignmentReminder } from "@/hooks/use-assignments";

export function AssignmentReminderBanner() {
  const reminders = useAssignmentReminders();
  const dismiss = useDismissAssignmentReminder();
  const items = reminders.data ?? [];
  if (items.length === 0) {
    return null;
  }

  return (
    <div className="border-b border-border bg-muted px-4 py-2">
      <div className="flex flex-col gap-2">
        {items.map((assignment) => (
          <div key={assignment.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p>
              Reminder:{" "}
              <Link
                className="font-medium underline-offset-2 hover:underline"
                href={`/families/${assignment.familySlug || assignment.familyId}/assignments/${assignment.id}`}
              >
                {assignment.title}
              </Link>
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={dismiss.isPending}
              onClick={() =>
                void dismiss.mutateAsync({
                  familyId: assignment.familySlug || assignment.familyId,
                  assignmentId: assignment.id,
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
