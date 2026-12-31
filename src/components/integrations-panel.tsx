"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ConnectOnWebsite, useNativeShell } from "@/components/native-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  useCalendarIntegration,
  useDisconnectGoogleCalendar,
  useSelectPersonalCalendars,
  useSetFamilyCalendar,
} from "@/hooks/use-calendar";
import { useDisconnectGoogleTasks, useTasksIntegration } from "@/hooks/use-tasks";
import { CanvasIntegrationsCard } from "@/components/canvas-integrations-card";

export function IntegrationsPanel() {
  const searchParams = useSearchParams();
  const status = useCalendarIntegration();
  const tasksStatus = useTasksIntegration();
  const disconnect = useDisconnectGoogleCalendar();
  const disconnectTasks = useDisconnectGoogleTasks();
  const selectCalendars = useSelectPersonalCalendars();
  const setFamilyCalendar = useSetFamilyCalendar();
  const [selected, setSelected] = useState<string[] | null>(null);
  const error = searchParams.get("error");
  const connected = searchParams.get("connected");
  const tasksError = searchParams.get("tasksError");
  const tasksConnected = searchParams.get("tasksConnected");

  const selectedIds = useMemo(() => {
    if (selected) {
      return selected;
    }
    return status.data?.calendars.filter((calendar) => calendar.selected).map((calendar) => calendar.id) ?? [];
  }, [selected, status.data?.calendars]);

  if (status.isLoading || tasksStatus.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading integrations…</p>;
  }
  if (status.isError || !status.data || tasksStatus.isError || !tasksStatus.data) {
    return <p className="text-sm text-destructive">Integrations could not be loaded.</p>;
  }

  const data = status.data;
  const tasks = tasksStatus.data;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold">Integrations</h2>
        <p className="text-sm text-muted-foreground">
          Connect optional services for this family. Google Calendar, Google Tasks, and Canvas are optional for each
          member.
        </p>
      </div>
      {error ? <p className="text-sm text-destructive">Google Calendar could not be connected.</p> : null}
      {connected ? <p className="text-sm text-muted-foreground">Google Calendar is connected.</p> : null}
      {tasksError ? <p className="text-sm text-destructive">Google Tasks could not be connected.</p> : null}
      {tasksConnected ? <p className="text-sm text-muted-foreground">Google Tasks is connected.</p> : null}
      <Card>
        <CardHeader>
          <CardTitle>Google Calendar</CardTitle>
          <CardDescription>
            Share selected calendars with your immediate family, and choose whether new events go to your calendar or the
            family calendar.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!data.configured ? (
            <p className="text-sm text-muted-foreground">Google Calendar is not configured for this app yet.</p>
          ) : null}
          {data.connected ? (
            <p className="text-sm">
              Connected as {data.googleEmail}
              {data.status === "needs_reconnect" ? ". Reconnect to keep syncing." : "."}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">No Google account is connected for the current member.</p>
          )}
          <div className="flex flex-wrap gap-2">
            {data.configured && data.canConnect ? (
              <ConnectForm><form action="/api/v1/integrations/google-calendar/connect" method="get">
                <Button type="submit">{data.connected ? "Reconnect Google Calendar" : "Connect Google Calendar"}</Button>
              </form></ConnectForm>
            ) : null}
            {data.connected ? (
              <Button type="button" variant="outline" disabled={disconnect.isPending} onClick={() => disconnect.mutate()}>
                Disconnect
              </Button>
            ) : null}
          </div>
          {data.connected ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium">Calendars shared with the family</legend>
              {data.calendars.map((calendar) => (
                <label key={calendar.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(calendar.id)}
                    onChange={(event) => {
                      const next = event.target.checked
                        ? [...selectedIds, calendar.id]
                        : selectedIds.filter((id) => id !== calendar.id);
                      setSelected(next);
                    }}
                  />
                  <span>
                    {calendar.summary}
                    {calendar.writable ? "" : " (read only)"}
                  </span>
                </label>
              ))}
              <Button
                type="button"
                disabled={selectCalendars.isPending}
                onClick={() => selectCalendars.mutate(selectedIds)}
              >
                Save shared calendars
              </Button>
            </fieldset>
          ) : null}
          {data.isOwner ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">Family calendar</p>
              {data.familyCalendar ? (
                <p className="text-sm text-muted-foreground">Current family calendar: {data.familyCalendar.summary}</p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Choose a writable calendar from your Google account to use as the family calendar.
                </p>
              )}
              {data.connected ? (
                <div className="flex flex-col gap-2">
                  {data.calendars
                    .filter((calendar) => calendar.writable)
                    .map((calendar) => (
                      <Button
                        key={calendar.id}
                        type="button"
                        variant={data.familyCalendar?.googleCalendarId === calendar.id ? "secondary" : "outline"}
                        disabled={setFamilyCalendar.isPending}
                        onClick={() => setFamilyCalendar.mutate(calendar.id)}
                      >
                        Use {calendar.summary} as family calendar
                      </Button>
                    ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Connect Google Calendar to choose the family calendar.</p>
              )}
            </div>
          ) : data.familyCalendar ? (
            <p className="text-sm text-muted-foreground">Family calendar: {data.familyCalendar.summary}</p>
          ) : (
            <p className="text-sm text-muted-foreground">The family owner has not chosen a family calendar yet.</p>
          )}
          {selectCalendars.isError ? <p className="text-sm text-destructive">{selectCalendars.error.message}</p> : null}
          {setFamilyCalendar.isError ? <p className="text-sm text-destructive">{setFamilyCalendar.error.message}</p> : null}
          {disconnect.isError ? <p className="text-sm text-destructive">{disconnect.error.message}</p> : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Google Tasks</CardTitle>
          <CardDescription>
            Sync your own lists, such as groceries and simple tasks. Family members can see every connected list.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!tasks.configured ? (
            <p className="text-sm text-muted-foreground">Google Tasks is not configured for this app yet.</p>
          ) : null}
          {tasks.connected ? (
            <p className="text-sm">
              Connected as {tasks.googleEmail}
              {tasks.status === "needs_reconnect" ? ". Reconnect to keep syncing." : "."}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">No Google account is connected for the current member.</p>
          )}
          <div className="flex flex-wrap gap-2">
            {tasks.configured && tasks.canConnect ? (
              <ConnectForm><form action="/api/v1/integrations/google-tasks/connect" method="get">
                <Button type="submit">{tasks.connected ? "Reconnect Google Tasks" : "Connect Google Tasks"}</Button>
              </form></ConnectForm>
            ) : null}
            {tasks.connected ? (
              <Button
                type="button"
                variant="outline"
                disabled={disconnectTasks.isPending}
                onClick={() => disconnectTasks.mutate()}
              >
                Disconnect
              </Button>
            ) : null}
          </div>
          {disconnectTasks.isError ? <p className="text-sm text-destructive">{disconnectTasks.error.message}</p> : null}
        </CardContent>
      </Card>
      <CanvasIntegrationsCard />
    </div>
  );
}

function ConnectForm({ children }: { children: React.ReactNode }) {
  return useNativeShell() ? <ConnectOnWebsite /> : children;
}
