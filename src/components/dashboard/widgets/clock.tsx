"use client";

import { useMemo } from "react";
import { CheckField, SelectField, useWidgetTitle, type SettingsProps, type WidgetProps } from "@/components/dashboard/widget-kit";
import { useNow } from "@/hooks/use-now";

function handAngles(now: Date, timeZone: string | undefined) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" }).formatToParts(now);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const [h, m, s] = [read("hour"), read("minute"), read("second")];
  return { hour: (h % 12) * 30 + m / 2, minute: m * 6 + s / 10, second: s * 6 };
}

function Hand({ angle, length, width, className }: { angle: number; length: number; width: number; className?: string }) {
  return <line x1="50" y1="50" x2="50" y2={50 - length} stroke="currentColor" strokeWidth={width} strokeLinecap="round" transform={`rotate(${angle} 50 50)`} className={className} />;
}

export default function ClockWidget({ settings }: WidgetProps<"clock">) {
  const now = useNow(1000);
  const timeZone = settings.timeZone ?? undefined;
  useWidgetTitle(settings.timeZone?.split("/").pop()?.replaceAll("_", " "));
  const time = now.toLocaleTimeString(undefined, {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    second: settings.showSeconds ? "2-digit" : undefined,
    hourCycle: settings.hour24 ? "h23" : "h12",
  });
  const date = settings.showDate ? (
    <p className="shrink-0 truncate text-xs text-muted-foreground">
      {now.toLocaleDateString(undefined, { timeZone, weekday: "short", month: "short", day: "numeric" })}
    </p>
  ) : null;

  if (settings.style === "analog") {
    const angles = handAngles(now, timeZone);
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 px-3 pb-3">
        <svg viewBox="0 0 100 100" role="img" aria-label={time} className="min-h-0 w-full flex-1">
          <circle cx="50" cy="50" r="47" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-border" />
          {Array.from({ length: 12 }, (_, i) => (
            <line key={i} x1="50" y1="7" x2="50" y2={i % 3 === 0 ? 14 : 11} stroke="currentColor" strokeWidth={i % 3 === 0 ? 2.5 : 1.5} transform={`rotate(${i * 30} 50 50)`} className="text-muted-foreground" />
          ))}
          <Hand angle={angles.hour} length={22} width={4} />
          <Hand angle={angles.minute} length={33} width={2.5} />
          {settings.showSeconds ? <Hand angle={angles.second} length={37} width={1.2} className="text-red-500" /> : null}
          <circle cx="50" cy="50" r="3" fill="currentColor" />
        </svg>
        {date}
      </div>
    );
  }
  return (
    <div className="mx-3 mb-3 flex min-h-0 flex-1 flex-col items-center justify-center gap-1 [container-type:size]">
      <p className={`leading-none font-semibold whitespace-nowrap tabular-nums ${settings.showSeconds ? "text-[min(14cqw,50cqh)]" : "text-[min(19cqw,55cqh)]"}`}>{time}</p>
      {date}
    </div>
  );
}

export function Settings({ settings, onChange }: SettingsProps<"clock">) {
  const zones = useMemo(() => {
    const all = Intl.supportedValuesOf("timeZone");
    return settings.timeZone && !all.includes(settings.timeZone) ? [settings.timeZone, ...all] : all;
  }, [settings.timeZone]);
  return (
    <>
      <SelectField label="Style" value={settings.style} options={[["digital", "Digital"], ["analog", "Analog"]]} onChange={(style) => onChange({ style })} />
      <SelectField
        label="Time zone"
        value={settings.timeZone ?? ""}
        options={[["", "This device"], ...zones.map((zone) => [zone, zone.replaceAll("_", " ")] as const)]}
        onChange={(value) => onChange({ timeZone: value || null })}
      />
      {settings.style === "digital" ? <CheckField label="24-hour time" checked={settings.hour24} onChange={(hour24) => onChange({ hour24 })} /> : null}
      <CheckField label="Show seconds" checked={settings.showSeconds} onChange={(showSeconds) => onChange({ showSeconds })} />
      <CheckField label="Show date" checked={settings.showDate} onChange={(showDate) => onChange({ showDate })} />
    </>
  );
}
