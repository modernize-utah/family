"use client";

import { MINDREADER_TARGET_MAX, MINDREADER_TARGET_MIN, MINDREADER_WINDOW } from "@/lib/mindreader";
import { cn } from "@/lib/utils";

const BANDS = [
  { width: 1, label: "1", className: "bg-amber-200" },
  { width: 1, label: "2", className: "bg-amber-300" },
  { width: 1, label: "3", className: "bg-orange-400" },
  { width: 1, label: "4", className: "bg-red-500" },
  { width: 1, label: "3", className: "bg-orange-400" },
  { width: 1, label: "2", className: "bg-amber-300" },
  { width: 1, label: "1", className: "bg-amber-200" },
];

export function MindreaderSpectrum({
  leftLabel,
  rightLabel,
  center,
  showTarget,
  interactive,
  caption,
  onChange,
}: {
  leftLabel: string;
  rightLabel: string;
  center: number;
  showTarget: boolean;
  interactive: boolean;
  caption?: string;
  onChange?: (center: number) => void;
}) {
  const clamped = Math.min(MINDREADER_TARGET_MAX, Math.max(MINDREADER_TARGET_MIN, center));
  const left = clamped - MINDREADER_WINDOW / 2;

  function setFromClientX(target: HTMLDivElement, clientX: number) {
    const rect = target.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    onChange?.(MINDREADER_TARGET_MIN + ratio * (MINDREADER_TARGET_MAX - MINDREADER_TARGET_MIN));
  }

  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-3 text-sm font-medium">
        <span>{leftLabel || "Left"}</span>
        <span className="text-right">{rightLabel || "Right"}</span>
      </div>
      <div
        className={cn(
          "relative h-28 overflow-hidden rounded-[999px] border bg-muted",
          interactive ? "cursor-pointer" : "",
        )}
        onPointerDown={(event) => {
          if (!interactive) {
            return;
          }
          event.currentTarget.setPointerCapture(event.pointerId);
          setFromClientX(event.currentTarget, event.clientX);
        }}
        onPointerMove={(event) => {
          if (!interactive || !event.currentTarget.hasPointerCapture(event.pointerId)) {
            return;
          }
          setFromClientX(event.currentTarget, event.clientX);
        }}
      >
        <div className="absolute inset-x-4 top-1/2 h-3 -translate-y-1/2 rounded-full bg-background/80" />
        {showTarget ? (
          <div
            className="absolute top-4 bottom-4 flex overflow-hidden rounded-md shadow-sm"
            style={{ left: `${left}%`, width: `${MINDREADER_WINDOW}%` }}
          >
            {BANDS.map((band, index) => (
              <div key={index} className={cn("flex flex-1 items-center justify-center text-[10px] font-semibold text-black", band.className)}>
                {band.label}
              </div>
            ))}
          </div>
        ) : (
          <div
            className="absolute top-3 bottom-3 rounded-md border-2 border-primary bg-primary/20"
            style={{ left: `${left}%`, width: `${MINDREADER_WINDOW}%` }}
          />
        )}
      </div>
      <p className="text-center text-xs text-muted-foreground">
        {caption ??
          (interactive
            ? "Drag the 20% window to the spot that fits."
            : showTarget
              ? "Write a clue that points to this window."
              : "The scoring window stays hidden until the reveal.")}
      </p>
    </div>
  );
}
