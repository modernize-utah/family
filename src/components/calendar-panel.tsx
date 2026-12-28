"use client";

import { FormEvent, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useDefaultFamily } from "@/hooks/use-families";
import {
  useCalendarEvents,
  useCalendarIntegration,
  useCreateCalendarEvent,
  useDeleteCalendarEvent,
  useSyncCalendar,
  useUpdateCalendarEvent,
} from "@/hooks/use-calendar";
import type { VisibleCalendarEvent } from "@/server/calendar/types";

function localInputValue(iso: string, allDay: boolean) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  if (allDay) {
    return date.toISOString().slice(0, 10);
  }
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toIso(value: string, allDay: boolean, exclusiveEnd = false) {
  if (allDay) {
    if (!exclusiveEnd) {
      return `${value}T00:00:00.000Z`;
    }
    const next = new Date(`${value}T00:00:00.000Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    return next.toISOString();
  }
  return new Date(value).toISOString();
}

function monthDays(anchor: Date) {
  const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const startWeekday = start.getDay();
  const days: Date[] = [];
  for (let i = 0; i < startWeekday; i += 1) {
    days.push(new Date(anchor.getFullYear(), anchor.getMonth(), i - startWeekday + 1));
  }
  const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate();
  for (let day = 1; day <= last; day += 1) {
    days.push(new Date(anchor.getFullYear(), anchor.getMonth(), day));
  }
  while (days.length % 7 !== 0) {
    const next = days.length - startWeekday - last + 1;
    days.push(new Date(anchor.getFullYear(), anchor.getMonth() + 1, next));
  }
  return days;
}

function sameDay(iso: string, day: Date) {
  const date = new Date(iso);
  return date.getFullYear() === day.getFullYear() && date.getMonth() === day.getMonth() && date.getDate() === day.getDate();
}

export function CalendarPanel() {
  const family = useDefaultFamily();
  const familyId = family.data?.id ?? "";
  const events = useCalendarEvents(familyId);
  const integration = useCalendarIntegration();
  const createEvent = useCreateCalendarEvent(familyId);
  const updateEvent = useUpdateCalendarEvent(familyId);
  const deleteEvent = useDeleteCalendarEvent(familyId);
  const sync = useSyncCalendar(familyId);
  const [month, setMonth] = useState(() => new Date());
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<VisibleCalendarEvent | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [allDay, setAllDay] = useState(false);
  const [destination, setDestination] = useState<"personal" | "family">("family");

  const days = useMemo(() => monthDays(month), [month]);
  const agenda = events.data ?? [];

  function resetForm() {
    setEditing(null);
    setTitle("");
    setDescription("");
    setLocation("");
    setStartsAt("");
    setEndsAt("");
    setAllDay(false);
    setDestination(integration.data?.familyCalendar ? "family" : "personal");
    setFormOpen(false);
  }

  function startCreate() {
    setEditing(null);
    setTitle("");
    setDescription("");
    setLocation("");
    setStartsAt("");
    setEndsAt("");
    setAllDay(false);
    setDestination(integration.data?.familyCalendar ? "family" : "personal");
    setFormOpen(true);
  }

  function startEdit(event: VisibleCalendarEvent) {
    setEditing(event);
    setTitle(event.title);
    setDescription(event.description);
    setLocation(event.location);
    setAllDay(event.allDay);
    setStartsAt(localInputValue(event.startsAt, event.allDay));
    setEndsAt(localInputValue(event.endsAt, event.allDay));
    setDestination(event.destination === "personal" ? "personal" : "family");
    setFormOpen(true);
  }

  async function onSubmit(formEvent: FormEvent) {
    formEvent.preventDefault();
    const payload = {
      title,
      description,
      location,
      startsAt: toIso(startsAt, allDay),
      endsAt: toIso(endsAt, allDay, true),
      allDay,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      destination,
    };
    if (editing) {
      await updateEvent.mutateAsync({ id: editing.id, ...payload });
    } else {
      await createEvent.mutateAsync(payload);
    }
    resetForm();
  }

  if (family.isLoading || events.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading calendar…</p>;
  }
  if (!family.data) {
    return <p className="text-sm text-muted-foreground">Join a family to use Calendar.</p>;
  }
  if (events.isError) {
    return <p className="text-sm text-destructive">Calendar could not be loaded.</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Calendar</h2>
          <p className="text-sm text-muted-foreground">
            Events from every synced family calendar. Private Google events show as busy to other members.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={startCreate}>
            Create event
          </Button>
          {integration.data?.connected || integration.data?.familyCalendar ? (
            <Button type="button" variant="outline" disabled={sync.isPending} onClick={() => sync.mutate()}>
              Sync now
            </Button>
          ) : null}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            {month.toLocaleString(undefined, { month: "long", year: "numeric" })}
          </CardTitle>
          <CardDescription>Month view of family-visible events.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
              Previous
            </Button>
            <Button type="button" variant="outline" onClick={() => setMonth(new Date())}>
              Today
            </Button>
            <Button type="button" variant="outline" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
              Next
            </Button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((label) => (
              <div key={label}>{label}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {days.map((day) => {
              const inMonth = day.getMonth() === month.getMonth();
              const dayEvents = agenda.filter((event) => sameDay(event.startsAt, day));
              return (
                <div
                  key={day.toISOString()}
                  className={`min-h-20 rounded-md border p-1 text-left ${inMonth ? "" : "opacity-40"}`}
                >
                  <div className="text-xs font-medium">{day.getDate()}</div>
                  {dayEvents.slice(0, 3).map((event) => (
                    <button
                      key={event.id}
                      type="button"
                      className="mt-1 block w-full truncate rounded bg-muted px-1 text-left text-[11px]"
                      onClick={() => (event.canEdit ? startEdit(event) : undefined)}
                    >
                      {event.title}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          if (!open) {
            resetForm();
            createEvent.reset();
            updateEvent.reset();
          }
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit event" : "Create event"}</DialogTitle>
            <DialogDescription>Choose My calendar or Family calendar as the destination.</DialogDescription>
          </DialogHeader>
          <form className="flex flex-col gap-3" onSubmit={onSubmit}>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="event-title">Title</Label>
              <Input id="event-title" value={title} onChange={(event) => setTitle(event.target.value)} required />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="event-start">Start</Label>
                <Input
                  id="event-start"
                  type={allDay ? "date" : "datetime-local"}
                  value={startsAt}
                  onChange={(event) => setStartsAt(event.target.value)}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="event-end">End</Label>
                <Input
                  id="event-end"
                  type={allDay ? "date" : "datetime-local"}
                  value={endsAt}
                  onChange={(event) => setEndsAt(event.target.value)}
                  required
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={allDay} onChange={(event) => setAllDay(event.target.checked)} />
              All day
            </label>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="event-location">Location</Label>
              <Input id="event-location" value={location} onChange={(event) => setLocation(event.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="event-description">Description</Label>
              <Textarea
                id="event-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium">Destination</legend>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="destination"
                  checked={destination === "personal"}
                  onChange={() => setDestination("personal")}
                  disabled={!integration.data?.connected}
                />
                My calendar
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="destination"
                  checked={destination === "family"}
                  onChange={() => setDestination("family")}
                  disabled={!integration.data?.familyCalendar}
                />
                Family calendar
              </label>
            </fieldset>
            {createEvent.isError ? <p className="text-sm text-destructive">{createEvent.error.message}</p> : null}
            {updateEvent.isError ? <p className="text-sm text-destructive">{updateEvent.error.message}</p> : null}
            <div className="flex gap-2">
              <Button type="submit" disabled={createEvent.isPending || updateEvent.isPending}>
                {editing ? "Save event" : "Create event"}
              </Button>
              <Button type="button" variant="outline" onClick={resetForm}>
                Cancel
              </Button>
              {editing ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={deleteEvent.isPending}
                  onClick={async () => {
                    await deleteEvent.mutateAsync(editing.id);
                    resetForm();
                  }}
                >
                  Delete
                </Button>
              ) : null}
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Card>
        <CardHeader>
          <CardTitle>Agenda</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {agenda.length === 0 ? (
            <p className="text-sm text-muted-foreground">No synced events yet.</p>
          ) : (
            agenda.map((event) => (
              <div key={event.id} className="rounded-md border p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{event.title}</p>
                    <p className="text-sm text-muted-foreground">
                      {new Date(event.startsAt).toLocaleString()} · {event.sourceLabel}
                    </p>
                    {event.location ? <p className="text-sm">{event.location}</p> : null}
                    {event.description ? <p className="text-sm text-muted-foreground">{event.description}</p> : null}
                  </div>
                  {event.canEdit ? (
                    <Button type="button" variant="outline" onClick={() => startEdit(event)}>
                      Edit
                    </Button>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
