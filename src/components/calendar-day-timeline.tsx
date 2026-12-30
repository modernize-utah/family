"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { EventExportLink } from "@/components/calendar-export";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useNow } from "@/hooks/use-now";
import { eventColorStyle, eventsOnDay, fillsDay, formatEventTime, initialScrollMinute, layoutDayEvents, localDateKey, minutesIntoDay } from "@/lib/calendar-view";
import { cn } from "@/lib/utils";
import type { VisibleCalendarEvent } from "@/server/calendar/types";

const HOUR_HEIGHT = 52;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const COLORS = [
  "bg-blue-600 text-white",
  "bg-emerald-700 text-white",
  "bg-violet-600 text-white",
  "bg-orange-700 text-white",
  "bg-rose-600 text-white",
  "bg-cyan-700 text-white",
];

const px = (minutes: number) => (minutes / 60) * HOUR_HEIGHT;

export function hourLabel(hour: number) {
  return new Date(2026, 0, 1, hour).toLocaleTimeString(undefined, { hour: "numeric" });
}

function eventColor(event: VisibleCalendarEvent) {
  if (event.busyOnly) {
    return "bg-zinc-500 text-white";
  }
  if (event.destination === "family") {
    return COLORS[0];
  }
  let hash = 0;
  for (const char of event.sourceId) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return COLORS[1 + (hash % (COLORS.length - 1))];
}

type Actions = {
  onEdit?: (event: VisibleCalendarEvent) => void;
  footer?: (event: VisibleCalendarEvent) => ReactNode;
};

function EventPopover({
  event,
  className,
  style,
  children,
  onEdit,
  footer,
}: Actions & { event: VisibleCalendarEvent; className: string; style?: React.CSSProperties; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const tint = eventColorStyle(event);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${event.title}, ${formatEventTime(event)}`}
          className={cn("overflow-hidden rounded-md px-2 text-left text-xs leading-tight hover:brightness-110 focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", tint ? undefined : eventColor(event), className)}
          style={tint ? { ...style, ...tint } : style}
        >
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent align="center" collisionPadding={12} className="flex max-h-80 w-72 flex-col gap-2 overflow-y-auto p-3 text-sm">
        <p className="font-medium">{event.title}</p>
        <p className="text-muted-foreground">
          {formatEventTime(event)}
          {event.sourceLabel ? ` · ${event.sourceLabel}` : ""}
        </p>
        {event.location ? <p>{event.location}</p> : null}
        {event.description ? <p className="break-words whitespace-pre-line text-muted-foreground">{event.description}</p> : null}
        <div className="flex flex-wrap gap-2">
          {onEdit && event.canEdit ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setOpen(false);
                onEdit(event);
              }}
            >
              Edit
            </Button>
          ) : null}
          <EventExportLink event={event} />
        </div>
        {footer?.(event)}
      </PopoverContent>
    </Popover>
  );
}

/** One day on an hourly grid. Fills the height of its flex parent. */
export function CalendarDayTimeline({
  day,
  events,
  startHour,
  ...actions
}: Actions & { day: Date; events: VisibleCalendarEvent[]; startHour?: number | null }) {
  const now = useNow(60_000);
  const scroller = useRef<HTMLDivElement>(null);
  const dayKey = localDateKey(day);
  const isToday = dayKey === localDateKey(now);
  const allDay = useMemo(() => eventsOnDay(events, day).filter((event) => fillsDay(event, day)), [events, day]);
  const placements = useMemo(() => layoutDayEvents(events, day), [events, day]);
  const scrolledFor = useRef("");

  useEffect(() => {
    const target = `${dayKey}:${startHour ?? "auto"}`;
    if (scroller.current && scrolledFor.current !== target) {
      scrolledFor.current = target;
      scroller.current.scrollTop = px(initialScrollMinute(placements, day, new Date(), startHour));
    }
  }, [day, dayKey, placements, startHour]);

  return (
    <div
      role="region"
      aria-label={`Schedule for ${day.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}`}
      className="flex min-h-0 flex-1 flex-col"
    >
      {allDay.length > 0 ? (
        <div className="flex max-h-24 shrink-0 border-b border-border py-1.5">
          <span className="w-14 shrink-0 pt-1 pr-2 text-right text-[10px] text-muted-foreground">All day</span>
          <div className="flex min-w-0 flex-1 flex-col gap-1 overflow-y-auto pr-2">
            {allDay.map((event) => (
              <EventPopover key={event.id} event={event} className="shrink-0 truncate py-1 font-medium" {...actions}>
                {event.title}
              </EventPopover>
            ))}
          </div>
        </div>
      ) : null}
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="relative mt-2 flex" style={{ height: HOUR_HEIGHT * 24 }}>
          <div className="w-14 shrink-0" aria-hidden>
            {HOURS.map((hour) => (
              <div key={hour} className="relative" style={{ height: HOUR_HEIGHT }}>
                {hour > 0 ? <span className="absolute -top-2 right-2 text-[10px] whitespace-nowrap text-muted-foreground">{hourLabel(hour)}</span> : null}
              </div>
            ))}
          </div>
          <div className="relative mr-2 min-w-0 flex-1 border-l border-border">
            {HOURS.map((hour) => (
              <div key={hour} className="border-t border-border" style={{ height: HOUR_HEIGHT }} aria-hidden />
            ))}
            {placements.map(({ event, start, end, column, columns }) => {
              const short = end - start < 45;
              return (
                <EventPopover
                  key={event.id}
                  event={event}
                  className="absolute z-[1] flex flex-col justify-start border border-card py-0.5"
                  style={{
                    top: px(start),
                    height: px(end - start),
                    left: `${(column / columns) * 100}%`,
                    width: `${100 / columns}%`,
                  }}
                  {...actions}
                >
                  {short ? (
                    <span className="truncate">
                      <span className="font-medium">{event.title}</span>, {formatEventTime(event).split(" – ")[0]}
                    </span>
                  ) : (
                    <>
                      <span className="truncate font-medium">{event.title}</span>
                      <span className="truncate opacity-90">{formatEventTime(event)}</span>
                      {event.location && end - start >= 75 ? <span className="truncate opacity-90">{event.location}</span> : null}
                    </>
                  )}
                </EventPopover>
              );
            })}
            {isToday ? (
              <div data-testid="now-line" className="pointer-events-none absolute inset-x-0 z-[2] h-0.5 bg-red-500" style={{ top: px(minutesIntoDay(now)) }} aria-hidden>
                <span className="absolute -top-1 -left-1.5 size-2.5 rounded-full bg-red-500" />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
