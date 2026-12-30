"use client";

import { FormEvent, useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { HiOutlineArrowDownTray, HiOutlineCalendarDays, HiOutlineChevronLeft, HiOutlineChevronRight, HiOutlinePlus } from "react-icons/hi2";
import { CalendarDayTimeline } from "@/components/calendar-day-timeline";
import { CalendarExportDialog, DayExportLink, EventExportLink } from "@/components/calendar-export";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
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
  dayDotColors,
  eventColorStyle,
  eventsOnDay,
  exportRange,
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
import { shiftDateKey } from "@/lib/calendar-ics";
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

/** The form shows the last day of an all-day event, while storage keeps the day after. */
function endInputValue(event: VisibleCalendarEvent) {
  const end = localInputValue(event.endsAt, event.allDay);
  if (!event.allDay || !end) {
    return end;
  }
  const start = localInputValue(event.startsAt, true);
  return end > start ? shiftDateKey(end, -1) : start;
}

/** A one-hour slot on the chosen day, starting next hour when that day is today. */
function defaultTimes(day: Date) {
  const now = new Date();
  const hour = localDateKey(day) === localDateKey(now) ? Math.min(now.getHours() + 1, 22) : 9;
  const at = (value: number) => `${localDateKey(day)}T${String(value).padStart(2, "0")}:00`;
  return { start: at(hour), end: at(hour + 1) };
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
      style={eventColorStyle(event)}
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
  const [exportOpen, setExportOpen] = useState(false);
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

  const defaultDestination = integration.data?.connected && !integration.data.familyCalendar ? "personal" : "family";

  function resetForm() {
    setEditing(null);
    setTitle("");
    setDescription("");
    setLocation("");
    setStartsAt("");
    setEndsAt("");
    setAllDay(false);
    setDestination(defaultDestination);
    setFormOpen(false);
  }

  function startCreate() {
    const times = defaultTimes(cursor);
    createEvent.reset();
    updateEvent.reset();
    setEditing(null);
    setTitle("");
    setDescription("");
    setLocation("");
    setStartsAt(times.start);
    setEndsAt(times.end);
    setAllDay(false);
    setDestination(defaultDestination);
    setFormOpen(true);
  }

  function toggleAllDay(next: boolean) {
    const times = defaultTimes(cursor);
    const convert = (value: string, fallback: string) => {
      if (!value) {
        return value;
      }
      return next ? value.slice(0, 10) : `${value.slice(0, 10)}${fallback.slice(10)}`;
    };
    setStartsAt(convert(startsAt, times.start));
    setEndsAt(convert(endsAt, times.end));
    setAllDay(next);
  }

  function changeStart(next: string) {
    setStartsAt(next);
    // Skip partial years typed into the date field.
    if (!next || !startsAt || !endsAt || next < "1900" || startsAt < "1900") {
      return;
    }
    // Keep the event's length when its start moves.
    const length = Date.parse(toIso(endsAt, allDay)) - Date.parse(toIso(startsAt, allDay));
    if (length >= 0) {
      setEndsAt(localInputValue(new Date(Date.parse(toIso(next, allDay)) + length).toISOString(), allDay));
    }
  }

  function startEdit(event: VisibleCalendarEvent) {
    createEvent.reset();
    updateEvent.reset();
    setEditing(event);
    setTitle(event.title);
    setDescription(event.description);
    setLocation(event.location);
    setAllDay(event.allDay);
    setStartsAt(localInputValue(event.startsAt, event.allDay));
    setEndsAt(endInputValue(event));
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
    try {
      if (editing) {
        await updateEvent.mutateAsync({ id: editing.id, ...payload });
      } else {
        await createEvent.mutateAsync(payload);
      }
    } catch {
      // The form shows the mutation error.
      return;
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
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Download calendar"
                title="Download calendar as .ics"
                onClick={() => setExportOpen(true)}
              >
                <HiOutlineArrowDownTray aria-hidden />
              </Button>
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
                        const dots = inMonth ? dayDotColors(eventsOnDay(allEvents ?? [], day)) : [];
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
                            {dots.length > 0 ? (
                              <span className="flex gap-px">
                                {dots.map((color) => (
                                  <span
                                    key={color ?? "default"}
                                    data-testid="day-dot"
                                    className={`size-1 rounded-full ${color ? "" : "bg-foreground"}`}
                                    style={color ? { backgroundColor: color } : undefined}
                                  />
                                ))}
                              </span>
                            ) : null}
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
        <aside className="flex h-[45%] min-h-0 w-full shrink-0 flex-col md:h-auto md:w-80" aria-label="Day schedule">
          <Card size="sm" className="min-h-0 flex-1">
            <CardHeader className="flex shrink-0 flex-row items-center justify-between gap-2">
              <CardTitle>
                {cursor.toLocaleDateString(undefined, {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })}
              </CardTitle>
              {eventsOnDay(allEvents ?? [], cursor).length > 0 ? (
                <DayExportLink familyId={familyId} day={cursorKey} size="sm" aria-label="Download this day as .ics">
                  .ics
                </DayExportLink>
              ) : null}
            </CardHeader>
            <CardContent className="flex min-h-0 flex-1 flex-col">
              <div className="flex min-h-0 flex-1 flex-col border-t border-border">
                <CalendarDayTimeline day={cursor} events={allEvents ?? []} onEdit={startEdit} />
              </div>
            </CardContent>
          </Card>
        </aside>
      )}

      {exportOpen ? (
        <CalendarExportDialog
          familyId={familyId}
          events={allEvents ?? []}
          initial={exportRange(cursor, view)}
          onClose={() => setExportOpen(false)}
        />
      ) : null}

      <Modal
        open={formOpen}
        onOpenChange={(open) => {
          if (!open) {
            resetForm();
            createEvent.reset();
            updateEvent.reset();
          }
        }}
        onSubmit={onSubmit}
        header={
          <ModalHeader
            title={editing ? "Edit event" : "Create event"}
            description={
              editing
                ? `On ${destination === "family" ? "Family calendar" : "My calendar"}.`
                : "Add an appointment or event to My calendar or Family calendar."
            }
          />
        }
        content={
          <ModalContent>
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
                  onChange={(event) => changeStart(event.target.value)}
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
              <input type="checkbox" checked={allDay} onChange={(event) => toggleAllDay(event.target.checked)} />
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
            {editing ? null : (
              <fieldset className="flex flex-col gap-2">
                <legend className="text-sm font-medium">Destination</legend>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="destination"
                    checked={destination === "personal"}
                    onChange={() => setDestination("personal")}
                  />
                  My calendar
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="destination"
                    checked={destination === "family"}
                    onChange={() => setDestination("family")}
                  />
                  Family calendar
                </label>
              </fieldset>
            )}
            {createEvent.isError ? <p className="text-sm text-destructive">{createEvent.error.message}</p> : null}
            {updateEvent.isError ? <p className="text-sm text-destructive">{updateEvent.error.message}</p> : null}
          </ModalContent>
        }
        footer={
          <ModalFooter>
            {editing ? <EventExportLink event={editing} size="default" /> : null}
            {editing ? (
              <Button
                type="button"
                variant="destructive"
                disabled={deleteEvent.isPending}
                onClick={async () => {
                  await deleteEvent.mutateAsync(editing.id);
                  resetForm();
                }}
              >
                Delete
              </Button>
            ) : null}
            <Button type="button" variant="secondary" onClick={resetForm}>
              Cancel
            </Button>
            <Button type="submit" disabled={createEvent.isPending || updateEvent.isPending}>
              {editing ? "Save event" : "Create event"}
            </Button>
          </ModalFooter>
        }
      />
    </div>
  );
}
