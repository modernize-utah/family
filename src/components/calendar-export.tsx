"use client";

import { useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { calendarExportPath, eventIcsFilename, eventsBetweenDays, parseUtcDateKey, rangeIcsFilename } from "@/lib/calendar-ics";
import type { VisibleCalendarEvent } from "@/server/calendar/types";

type LinkProps = Pick<ComponentProps<typeof Button>, "size" | "className" | "aria-label" | "title"> & {
  children?: ReactNode;
  onDownload?: () => void;
};

const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

function DownloadLink({ href, filename, children = "Download .ics", onDownload, ...props }: LinkProps & { href: string; filename: string }) {
  return (
    <Button asChild variant="outline" {...props}>
      <a href={href} download={filename} onClick={onDownload}>
        <Download aria-hidden />
        {children}
      </a>
    </Button>
  );
}

export function EventExportLink({ event, size = "sm", ...props }: LinkProps & { event: VisibleCalendarEvent }) {
  return (
    <DownloadLink
      href={calendarExportPath(event.familyId, { eventId: event.id })}
      filename={eventIcsFilename(event.title)}
      size={size}
      {...props}
    />
  );
}

export function DayExportLink({ familyId, day, ...props }: LinkProps & { familyId: string; day: string }) {
  return (
    <DownloadLink
      href={calendarExportPath(familyId, { from: day, to: day, timeZone: browserTimeZone() })}
      filename={rangeIcsFilename(day, day)}
      {...props}
    />
  );
}

/** Mount only while open, so each opening starts from the given range. */
export function CalendarExportDialog({
  familyId,
  events,
  initial,
  onClose,
}: {
  familyId: string;
  events: VisibleCalendarEvent[];
  initial: { from: string; to: string };
  onClose: () => void;
}) {
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const timeZone = browserTimeZone();
  const problem =
    !parseUtcDateKey(from) || !parseUtcDateKey(to)
      ? "Choose a first and last day."
      : to < from
        ? "The last day must be on or after the first day."
        : "";
  const count = useMemo(() => (problem ? 0 : eventsBetweenDays(events, from, to, timeZone).length), [events, from, to, timeZone, problem]);

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      size="Small"
      header={<ModalHeader title="Download calendar" description="Save one day or a range of days as an .ics file for other calendar apps." />}
      content={
        <ModalContent>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="export-from">First day</Label>
              <Input
                id="export-from"
                type="date"
                value={from}
                onChange={(event) => {
                  const next = event.target.value;
                  if (from === to && next) {
                    setTo(next);
                  }
                  setFrom(next);
                }}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="export-to">Last day</Label>
              <Input id="export-to" type="date" min={from} value={to} onChange={(event) => setTo(event.target.value)} />
            </div>
          </div>
          <p role="status" className={problem ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
            {problem || (count === 0 ? "No events on these days." : `${count} ${count === 1 ? "event" : "events"} will be downloaded.`)}
          </p>
        </ModalContent>
      }
      footer={
        <ModalFooter>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          {count > 0 ? (
            <DownloadLink
              href={calendarExportPath(familyId, { from, to, timeZone })}
              filename={rangeIcsFilename(from, to)}
              // Let the browser start the download before the link is removed.
              onDownload={() => setTimeout(onClose, 0)}
            />
          ) : (
            <Button type="button" variant="outline" disabled>
              <Download aria-hidden />
              Download .ics
            </Button>
          )}
        </ModalFooter>
      }
    />
  );
}
