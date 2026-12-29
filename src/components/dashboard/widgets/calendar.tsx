"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { CalendarDayTimeline, hourLabel } from "@/components/calendar-day-timeline";
import { CheckField, CheckGroup, SelectField, toggle, WidgetLink, WidgetQuery, type SettingsProps, type WidgetProps } from "@/components/dashboard/widget-kit";
import { Button } from "@/components/ui/button";
import { useCalendarEvents } from "@/hooks/use-calendar";
import { useToday } from "@/hooks/use-now";
import { addDays, calendarPath } from "@/lib/calendar-view";

export default function CalendarWidget({ familyId, settings }: WidgetProps<"calendar">) {
  const events = useCalendarEvents(familyId);
  const today = useToday();
  // Stored as an offset so the widget returns to today on reload.
  const [offset, setOffset] = useState(0);
  const day = useMemo(() => addDays(today, offset), [today, offset]);
  const visible = useMemo(
    () => (settings.sourceIds.length === 0 ? (events.data ?? []) : (events.data ?? []).filter((event) => settings.sourceIds.includes(event.sourceId))),
    [events.data, settings.sourceIds],
  );
  const label = day.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

  return (
    <WidgetQuery query={events} label="Calendar">
      {() => (
        <>
          <div className="flex shrink-0 items-center gap-1 border-b border-border px-3 pb-2">
            <p className="min-w-0 flex-1 truncate font-medium" aria-live="polite">
              {offset === 0 ? `Today, ${label}` : label}
            </p>
            {offset !== 0 ? (
              <Button type="button" size="sm" variant="outline" onClick={() => setOffset(0)}>
                Today
              </Button>
            ) : null}
            <Button type="button" size="icon-sm" variant="ghost" aria-label="Previous day" onClick={() => setOffset(offset - 1)}>
              <ChevronLeft aria-hidden />
            </Button>
            <Button type="button" size="icon-sm" variant="ghost" aria-label="Next day" onClick={() => setOffset(offset + 1)}>
              <ChevronRight aria-hidden />
            </Button>
          </div>
          <CalendarDayTimeline
            day={day}
            events={visible}
            startHour={settings.startHour}
            footer={() => <WidgetLink href={calendarPath("day", day)}>Open in Calendar</WidgetLink>}
          />
        </>
      )}
    </WidgetQuery>
  );
}

const HOUR_OPTIONS: Array<[string, string]> = [["", "Automatic"], ...Array.from({ length: 24 }, (_, hour): [string, string] => [String(hour), hourLabel(hour)])];

export function Settings({ familyId, settings, onChange }: SettingsProps<"calendar">) {
  const events = useCalendarEvents(familyId);
  const sources = new Map((events.data ?? []).map((event) => [event.sourceId, event.sourceLabel || "Calendar"]));
  const chosen = settings.sourceIds.filter((id) => sources.has(id));
  return (
    <>
      <SelectField
        label="Start scrolled to"
        hint="Automatic shows the current time today and the first event on other days."
        value={settings.startHour == null ? "" : String(settings.startHour)}
        options={HOUR_OPTIONS}
        onChange={(value) => onChange({ startHour: value === "" ? null : Number(value) })}
      />
      {sources.size > 0 ? (
        <CheckGroup label="Calendars" hint="Leave all unchecked to show every calendar.">
          {[...sources].map(([id, label]) => (
            <CheckField key={id} label={label} checked={chosen.includes(id)} onChange={(on) => onChange({ sourceIds: toggle(chosen, id, on) })} />
          ))}
        </CheckGroup>
      ) : null}
    </>
  );
}
