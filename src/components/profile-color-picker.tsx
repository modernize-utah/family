"use client";

import { Ban, Check } from "lucide-react";
import { PROFILE_COLORS, textColorOn } from "@/lib/person-avatar";
import { cn } from "@/lib/utils";

const swatchClass =
  "flex size-8 shrink-0 items-center justify-center rounded-full outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring";
const selectedClass = "ring-2 ring-foreground ring-offset-2 ring-offset-background";

export function ProfileColorPicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (color: string | null) => void;
}) {
  const custom = Boolean(value) && !PROFILE_COLORS.some((color) => color.value === value);
  return (
    <div role="group" aria-labelledby="profileColorLabel" aria-describedby="profileColorHelp" className="flex flex-col gap-2">
      <span id="profileColorLabel" className="text-sm leading-none font-medium">
        Profile color
      </span>
      <div className="flex flex-wrap items-center gap-2.5 py-1">
        <button
          type="button"
          aria-label="No color"
          title="No color"
          aria-pressed={!value}
          className={cn(swatchClass, "border border-border bg-muted text-muted-foreground", !value && selectedClass)}
          onClick={() => onChange(null)}
        >
          <Ban className="size-4" aria-hidden />
        </button>
        {PROFILE_COLORS.map((color) => (
          <button
            key={color.value}
            type="button"
            aria-label={color.name}
            title={color.name}
            aria-pressed={value === color.value}
            className={cn(swatchClass, value === color.value && selectedClass)}
            style={{ backgroundColor: color.value, color: textColorOn(color.value) }}
            onClick={() => onChange(color.value)}
          >
            {value === color.value ? <Check className="size-4" aria-hidden /> : null}
          </button>
        ))}
        <label className="flex cursor-pointer items-center gap-2 pl-1 text-sm">
          <span
            className={cn(
              "relative size-8 shrink-0 rounded-full has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-ring",
              custom && selectedClass,
            )}
            style={{
              background: custom && value ? value : "conic-gradient(#ef4444, #eab308, #22c55e, #06b6d4, #6366f1, #d946ef, #ef4444)",
            }}
          >
            <input
              type="color"
              value={value ?? "#2563eb"}
              onChange={(event) => onChange(event.target.value)}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
          </span>
          Custom
        </label>
      </div>
      <p id="profileColorHelp" className="text-xs text-muted-foreground">
        This color identifies you on your avatar and on your calendar events.
      </p>
    </div>
  );
}
