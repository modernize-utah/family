"use client";

import { FormEvent, useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { HiOutlineCalendarDays, HiOutlineChevronLeft, HiOutlineChevronRight, HiOutlinePlus } from "react-icons/hi2";
import { CalendarDayTimeline } from "@/components/calendar-day-timeline";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { useCanvasIntegration } from "@/hooks/use-canvas";
import {
  CALENDAR_VIEWS,
  MONTH_LABELS,
  WEEKDAY_LABELS,
  calendarPath,
  eventsOnDay,
  formatEventTime,
  isCalendarView,
  localDateKey,
  monthDays,
  parseDateKey,
  setMonthYear,
  shiftCursor,
  startOfDay,
  viewTitle,
  weekDays,
  yearMonths,
  yearOptions,
  type CalendarView,
} from "@/lib/calendar-view";
import type { VisibleCalendarEvent } from "@/server/calendar/types";

const selectClass = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm";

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

function EventChip({
  event,
  onSelect,
}: {
  event: VisibleCalendarEvent;
  onSelect: (event: VisibleCalendarEvent) => void;
}) {
  return (
    <button
      type="button"
      className="mt-1 block w-full truncate rounded bg-muted px-1 text-left text-[11px]"
      onClick={(clickEvent) => {
        clickEvent.stopPropagation();
        onSelect(event);
      }}
    >
      {event.allDay ? event.title : `${formatEventTime(event).split(" – ")[0]} ${event.title}`}
    </button>
  );
}

function daySelectLabel(day: Date) {
  return `Select ${day.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}`;
}

function onDayKeyDown(event: KeyboardEvent<HTMLElement>, day: Date, selectDay: (day: Date) => void) {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    selectDay(day);
  }
}

function DaySchedule({
  day,
  events,
  onEdit,
}: {
  day: Date;
  events: VisibleCalendarEvent[];
  onEdit: (event: VisibleCalendarEvent) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {events.length === 0 ? (
        <p className="text-sm text-muted-foreground">No events on this day.</p>
      ) : (
        events.map((event) => (
          <div key={event.id} className="rounded-md border p-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-medium">{event.title}</p>
                <p className="text-sm text-muted-foreground">
                  {formatEventTime(event)} · {event.sourceLabel}
                </p>
                {event.location ? <p className="text-sm">{event.location}</p> : null}
                {event.description ? <p className="text-sm text-muted-foreground">{event.description}</p> : null}
              </div>
              {event.canEdit ? (
                <Button type="button" variant="outline" onClick={() => onEdit(event)}>
                  Edit
                </Button>
              ) : null}
            </div>
          </div>
        ))
      )}
      <p className="sr-only">
        Schedule for {day.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
      </p>
    </div>
  );
}

export function CalendarPanel({ view: viewParam, date: dateParam }: { view?: string; date?: string }) {
  const router = useRouter();
  const family = useDefaultFamily();
  const familyId = family.data?.id ?? "";
  const events = useCalendarEvents(familyId);
  const integration = useCalendarIntegration();
  const canvas = useCanvasIntegration();
  const createEvent = useCreateCalendarEvent(familyId);
  const updateEvent = useUpdateCalendarEvent(familyId);
  const deleteEvent = useDeleteCalendarEvent(familyId);
  const sync = useSyncCalendar(familyId);
  const view: CalendarView = viewParam && isCalendarView(viewParam) ? viewParam : "month";
  const cursor = useMemo(() => (dateParam ? parseDateKey(dateParam) : null) ?? startOfDay(new Date()), [dateParam]);
  const cursorKey = localDateKey(cursor);
  const canonicalPath = calendarPath(view, cursor);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<VisibleCalendarEvent | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [allDay, setAllDay] = useState(false);
  const [destination, setDestination] = useState<"personal" | "family">("family");

  const allEvents = events.data;
  const years = useMemo(() => yearOptions(cursor.getFullYear()), [cursor]);
  const todayKey = localDateKey(new Date());

  useEffect(() => {
    if (viewParam !== view || dateParam !== cursorKey) {
      router.replace(canonicalPath);
    }
  }, [canonicalPath, cursorKey, dateParam, router, view, viewParam]);

  function go(nextView: CalendarView, nextDate: Date) {
    router.push(calendarPath(nextView, nextDate));
  }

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

  function selectDay(day: Date) {
    go(view, day);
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

  const monthGrid = monthDays(cursor);
  const weekGrid = weekDays(cursor);
  const monthsInYear = yearMonths(cursor.getFullYear());
  const dayEvents = eventsOnDay(allEvents ?? [], cursor);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-4 md:flex-row md:p-6">
      <Card size="sm" className={`min-h-0 min-w-0 flex-1 ${view === "day" ? "" : "overflow-y-auto"}`}>
        <CardHeader>
          <CardTitle>{viewTitle(cursor, view)}</CardTitle>
        </CardHeader>
        <CardContent className={`flex flex-col gap-2 ${view === "day" ? "min-h-0 flex-1" : ""}`}>
          <div className="flex flex-wrap items-center gap-2">
            <select
              id="calendar-month"
              aria-label="Month"
              className={selectClass}
              value={cursor.getMonth()}
              onChange={(event) => go(view, setMonthYear(cursor, cursor.getFullYear(), Number(event.target.value)))}
            >
              {MONTH_LABELS.map((label, month) => (
                <option key={label} value={month}>
                  {label}
                </option>
              ))}
            </select>
            <select
              id="calendar-year"
              aria-label="Year"
              className={selectClass}
              value={cursor.getFullYear()}
              onChange={(event) => go(view, setMonthYear(cursor, Number(event.target.value), cursor.getMonth()))}
            >
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Calendar view">
              {CALENDAR_VIEWS.map((option) => (
                <Button
                  key={option.id}
                  type="button"
                  variant={view === option.id ? "secondary" : "outline"}
                  aria-pressed={view === option.id}
                  onClick={() => go(option.id, cursor)}
                >
                  {option.label}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1 sm:ml-auto">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Previous"
                onClick={() => go(view, shiftCursor(cursor, view, -1))}
              >
                <HiOutlineChevronLeft aria-hidden />
              </Button>
              <Button type="button" variant="outline" size="icon" aria-label="Today" onClick={() => go(view, new Date())}>
                <HiOutlineCalendarDays aria-hidden />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Next"
                onClick={() => go(view, shiftCursor(cursor, view, 1))}
              >
                <HiOutlineChevronRight aria-hidden />
              </Button>
              {integration.data?.connected ||
              integration.data?.familyCalendar ||
              canvas.data?.connected ||
              canvas.data?.calendarConnected ? (
                <Button type="button" variant="outline" disabled={sync.isPending} onClick={() => sync.mutate()}>
                  Sync now
                </Button>
              ) : null}
              <Button type="button" size="icon" aria-label="Create event" onClick={startCreate}>
                <HiOutlinePlus aria-hidden />
              </Button>
            </div>
          </div>

          {view === "year" ? (
            <div className="grid grid-cols-3 gap-3">
              {monthsInYear.map((monthStart) => {
                const monthGridDays = monthDays(monthStart);
                return (
                  <div key={monthStart.getMonth()} className="flex flex-col gap-1">
                    <div className="text-sm font-medium">{MONTH_LABELS[monthStart.getMonth()]}</div>
                    <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] text-muted-foreground">
                      {WEEKDAY_LABELS.map((label) => (
                        <div key={label}>{label.slice(0, 1)}</div>
                      ))}
                    </div>
                    <div className="grid grid-cols-7 gap-0.5">
                      {monthGridDays.map((day) => {
                        const inMonth = day.getMonth() === monthStart.getMonth();
                        const isToday = localDateKey(day) === todayKey;
                        const isSelected = localDateKey(day) === cursorKey;
                        const hasEvents = eventsOnDay(allEvents ?? [], day).length > 0;
                        return (
                          <div
                            key={`${monthStart.getMonth()}-${localDateKey(day)}`}
                            aria-label={inMonth ? daySelectLabel(day) : undefined}
                            aria-current={isSelected ? "date" : undefined}
                            aria-hidden={!inMonth}
                            tabIndex={inMonth ? 0 : undefined}
                            className={`flex min-h-6 cursor-pointer flex-col items-center justify-center rounded-sm text-[11px] ${inMonth ? "" : "pointer-events-none opacity-0"} ${isSelected ? "bg-muted font-medium ring-1 ring-foreground" : isToday ? "ring-1 ring-foreground" : ""}`}
                            onClick={() => (inMonth ? selectDay(day) : undefined)}
                            onKeyDown={(event) => (inMonth ? onDayKeyDown(event, day, selectDay) : undefined)}
                          >
                            {day.getDate()}
                            {inMonth && hasEvents ? <span className="size-1 rounded-full bg-foreground" /> : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          {view === "month" ? (
            <>
              <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
                {WEEKDAY_LABELS.map((label) => (
                  <div key={label}>{label}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {monthGrid.map((day) => {
                  const inMonth = day.getMonth() === cursor.getMonth();
                  const dayEventsForCell = eventsOnDay(allEvents ?? [], day);
                  const isToday = localDateKey(day) === todayKey;
                  const isSelected = localDateKey(day) === cursorKey;
                  return (
                    <div
                      key={localDateKey(day)}
                      aria-label={daySelectLabel(day)}
                      aria-current={isSelected ? "date" : undefined}
                      tabIndex={0}
                      className={`min-h-20 cursor-pointer rounded-md border p-1 text-left ${inMonth ? "" : "opacity-40"} ${isSelected ? "border-foreground bg-muted" : isToday ? "border-foreground" : ""}`}
                      onClick={() => selectDay(day)}
                      onKeyDown={(event) => onDayKeyDown(event, day, selectDay)}
                    >
                      <div className="text-xs font-medium">{day.getDate()}</div>
                      {dayEventsForCell.slice(0, 3).map((event) => (
                        <EventChip
                          key={event.id}
                          event={event}
                          onSelect={(selected) => {
                            selectDay(day);
                            if (selected.canEdit) {
                              startEdit(selected);
                            }
                          }}
                        />
                      ))}
                    </div>
                  );
                })}
              </div>
            </>
          ) : null}

          {view === "week" ? (
            <div className="overflow-x-auto">
              <div className="grid min-w-[42rem] grid-cols-7 gap-1">
                {weekGrid.map((day) => {
                  const dayEventsForCell = eventsOnDay(allEvents ?? [], day);
                  const isToday = localDateKey(day) === todayKey;
                  const isSelected = localDateKey(day) === cursorKey;
                  return (
                    <div
                      key={localDateKey(day)}
                      aria-label={daySelectLabel(day)}
                      aria-current={isSelected ? "date" : undefined}
                      tabIndex={0}
                      className={`min-h-48 cursor-pointer rounded-md border p-2 ${isSelected ? "border-foreground bg-muted" : isToday ? "border-foreground" : ""}`}
                      onClick={() => selectDay(day)}
                      onKeyDown={(event) => onDayKeyDown(event, day, selectDay)}
                    >
                      <div className="mb-2 text-left">
                        <div className="text-xs text-muted-foreground">{WEEKDAY_LABELS[day.getDay()]}</div>
                        <div className="text-sm font-medium">
                          {day.toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                        </div>
                      </div>
                      {dayEventsForCell.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No events</p>
                      ) : (
                        dayEventsForCell.map((event) => (
                          <EventChip
                            key={event.id}
                            event={event}
                            onSelect={(selected) => {
                              selectDay(day);
                              if (selected.canEdit) {
                                startEdit(selected);
                              }
                            }}
                          />
                        ))
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
          {view === "day" ? (
            <div className="mt-2 flex min-h-0 flex-1 flex-col border-t border-border">
              <CalendarDayTimeline day={cursor} events={allEvents ?? []} onEdit={startEdit} />
            </div>
          ) : null}
        </CardContent>
      </Card>

      {view === "day" ? null : (
      <aside className="flex w-full shrink-0 flex-col md:w-80" aria-label="Day schedule">
        <Card size="sm" className="md:sticky md:top-0 md:max-h-full md:overflow-y-auto">
          <CardHeader className="flex flex-row items-start justify-between gap-2">
            <CardTitle>
              {cursor.toLocaleDateString(undefined, {
                weekday: "long",
                month: "long",
                day: "numeric",
              })}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <DaySchedule day={cursor} events={dayEvents} onEdit={startEdit} />
          </CardContent>
        </Card>
      </aside>
      )}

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
    </div>
  );
}
