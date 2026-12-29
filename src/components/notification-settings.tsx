"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useMe } from "@/hooks/use-me";
import { usePush } from "@/hooks/use-push";
import { disablePush, enablePush, reloadPushState, testPush, type PushStatus } from "@/lib/push-client";

const MESSAGES: Record<PushStatus, string> = {
  loading: "Checking this device…",
  unavailable: "Notifications are not available right now.",
  unsupported: "This browser does not support notifications.",
  browser:
    "Install Family to get notifications. On Android, open the Chrome menu and choose Install app or Add to Home screen. On a computer, use the install icon in Chrome's address bar. Then open the installed app.",
  blocked:
    "Notifications are blocked for Family. Allow them in your device or browser settings for this app, then check again.",
  off: "Notifications are off on this device.",
  on: "Notifications are on for this device.",
  error: "",
};

export function NotificationSettings() {
  const push = usePush();
  const me = useMe();
  const [tested, setTested] = useState(false);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notifications</CardTitle>
        <CardDescription>Get notified about new messages, responsibility alerts, and meal requests.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-4 text-sm">
        {MESSAGES[push.status] ? <p>{MESSAGES[push.status]}</p> : null}
        {me.data?.proxy?.active && (push.status === "on" || push.status === "off") ? (
          <p className="text-muted-foreground">
            This device gets notifications for your own account, even while you are switched to another member.
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {push.status === "off" ? (
            <Button type="button" disabled={push.busy} onClick={() => void enablePush()}>
              Turn on notifications
            </Button>
          ) : null}
          {push.status === "on" ? (
            <>
              <Button
                type="button"
                disabled={push.busy}
                onClick={async () => {
                  setTested(false);
                  setTested(await testPush());
                }}
              >
                Send test notification
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={push.busy}
                onClick={() => {
                  setTested(false);
                  void disablePush();
                }}
              >
                Turn off
              </Button>
            </>
          ) : null}
          {push.status === "blocked" || push.status === "error" ? (
            <Button type="button" variant="outline" onClick={() => void reloadPushState()}>
              Check again
            </Button>
          ) : null}
        </div>
        {tested ? <p role="status">Test notification sent.</p> : null}
        {push.error ? (
          <p role="alert" className="text-destructive">
            {push.error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
