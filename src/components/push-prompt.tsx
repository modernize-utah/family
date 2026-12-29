"use client";

import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { usePush } from "@/hooks/use-push";
import { dismissPushPrompt, enablePush } from "@/lib/push-client";

export function PushPrompt() {
  const push = usePush();
  const pathname = usePathname();
  if (push.status !== "off" || push.promptDismissed || pathname === "/settings/notifications") {
    return null;
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted px-4 py-2 text-sm">
      <div>
        <p>Get notified about new messages, alerts, and requests.</p>
        {push.error ? (
          <p role="alert" className="text-destructive">
            {push.error}
          </p>
        ) : null}
      </div>
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={push.busy} onClick={() => void enablePush()}>
          Turn on notifications
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={push.busy} onClick={dismissPushPrompt}>
          Not now
        </Button>
      </div>
    </div>
  );
}
