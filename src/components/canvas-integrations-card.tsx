"use client";

import { FormEvent, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ConnectOnWebsite } from "@/components/native-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useCanvasIntegration,
  useConnectCanvas,
  useConnectCanvasCalendar,
  useConnectCanvasToken,
  useDisconnectCanvas,
  useDisconnectCanvasCalendar,
} from "@/hooks/use-canvas";
import { inNativeShell } from "@/lib/native-shell";

export function CanvasIntegrationsCard() {
  const searchParams = useSearchParams();
  const status = useCanvasIntegration();
  const connect = useConnectCanvas();
  const connectToken = useConnectCanvasToken();
  const disconnect = useDisconnectCanvas();
  const connectCalendar = useConnectCanvasCalendar();
  const disconnectCalendar = useDisconnectCanvasCalendar();
  const [canvasUrl, setCanvasUrl] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [feedUrl, setFeedUrl] = useState("");
  const [needsToken, setNeedsToken] = useState(false);
  const [needsWebsite, setNeedsWebsite] = useState(false);
  const canvasError = searchParams.get("canvasError");
  const canvasConnected = searchParams.get("canvasConnected");

  async function onConnect(event: FormEvent) {
    event.preventDefault();
    const started = await connect.mutateAsync(canvasUrl);
    if (started.mode === "oauth" && started.url) {
      if (inNativeShell()) {
        setNeedsWebsite(true);
        return;
      }
      window.location.href = started.url;
      return;
    }
    setNeedsToken(true);
  }

  async function onToken(event: FormEvent) {
    event.preventDefault();
    await connectToken.mutateAsync({ canvasUrl, accessToken });
    setAccessToken("");
    setNeedsToken(false);
  }

  async function onCalendar(event: FormEvent) {
    event.preventDefault();
    await connectCalendar.mutateAsync(feedUrl);
    setFeedUrl("");
  }

  if (status.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading Canvas…</p>;
  }
  if (status.isError || !status.data) {
    return <p className="text-sm text-destructive">Canvas could not be loaded.</p>;
  }

  const data = status.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Canvas</CardTitle>
        <CardDescription>
          Connect a school Canvas account to see due work. If the school has a developer key, you will sign in with
          Canvas. Otherwise you can paste a temporary access token that expires in 30 days. You can also add a personal
          Canvas calendar feed. School events stay read-only and never sync to Google Calendar.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {canvasError ? <p className="text-sm text-destructive">Canvas could not be connected.</p> : null}
        {canvasConnected ? <p className="text-sm text-muted-foreground">Canvas is connected.</p> : null}
        {data.connected ? (
          <p className="text-sm">
            Connected to {data.host}
            {data.canvasUserName ? ` as ${data.canvasUserName}` : ""}
            {data.authMethod === "token" ? " with a temporary token" : ""}
            {data.status === "needs_reconnect" ? ". Reconnect to keep syncing." : "."}
            {data.expiresAt ? ` Token expires ${new Date(data.expiresAt).toLocaleDateString()}.` : ""}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">No Canvas account is connected for the current member.</p>
        )}
        {data.canConnect ? (
          <form className="flex flex-col gap-2" onSubmit={onConnect}>
            <Label htmlFor="canvas-url">School Canvas URL</Label>
            <Input
              id="canvas-url"
              value={canvasUrl}
              onChange={(event) => setCanvasUrl(event.target.value)}
              placeholder="https://school.instructure.com"
              required
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={connect.isPending}>
                {data.connected ? "Reconnect Canvas" : "Connect Canvas"}
              </Button>
              {data.connected ? (
                <Button type="button" variant="outline" disabled={disconnect.isPending} onClick={() => disconnect.mutate()}>
                  Disconnect Canvas
                </Button>
              ) : null}
            </div>
          </form>
        ) : null}
        {needsWebsite ? <ConnectOnWebsite /> : null}
        {needsToken ? (
          <form className="flex flex-col gap-2" onSubmit={onToken}>
            <Label htmlFor="canvas-token">Temporary Canvas access token</Label>
            <Input
              id="canvas-token"
              type="password"
              value={accessToken}
              onChange={(event) => setAccessToken(event.target.value)}
              required
            />
            <p className="text-sm text-muted-foreground">
              This school does not have a developer key yet. Paste a personal access token. Family stores it for 30 days.
            </p>
            <Button type="submit" disabled={connectToken.isPending}>
              Save token
            </Button>
          </form>
        ) : null}
        {data.calendarConnected ? (
          <p className="text-sm">
            Calendar feed connected for {data.calendarHost}
            {data.calendarStatus === "needs_reconnect" ? ". Reconnect the feed to keep syncing." : "."}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">No Canvas calendar feed is connected.</p>
        )}
        {data.canConnect ? (
          <form className="flex flex-col gap-2" onSubmit={onCalendar}>
            <Label htmlFor="canvas-feed">Canvas calendar URL (.ics)</Label>
            <Input
              id="canvas-feed"
              value={feedUrl}
              onChange={(event) => setFeedUrl(event.target.value)}
              placeholder="https://school.instructure.com/feeds/calendars/user_….ics"
              required
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={connectCalendar.isPending}>
                {data.calendarConnected ? "Replace calendar feed" : "Connect calendar feed"}
              </Button>
              {data.calendarConnected ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={disconnectCalendar.isPending}
                  onClick={() => disconnectCalendar.mutate()}
                >
                  Disconnect calendar feed
                </Button>
              ) : null}
            </div>
          </form>
        ) : null}
        {connect.isError ? <p className="text-sm text-destructive">{connect.error.message}</p> : null}
        {connectToken.isError ? <p className="text-sm text-destructive">{connectToken.error.message}</p> : null}
        {connectCalendar.isError ? <p className="text-sm text-destructive">{connectCalendar.error.message}</p> : null}
        {disconnect.isError ? <p className="text-sm text-destructive">{disconnect.error.message}</p> : null}
      </CardContent>
    </Card>
  );
}
