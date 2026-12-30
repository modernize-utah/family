"use client";

import { useMemo, useState } from "react";
import { HiOutlineXMark } from "react-icons/hi2";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type PillOption = {
  value: string;
  label: string;
};

export function PillInput({
  id,
  options,
  value,
  onChange,
  placeholder = "Add",
  disabled = false,
}: {
  id?: string;
  options: PillOption[];
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = useMemo(
    () => value.map((item) => options.find((option) => option.value === item)).filter(Boolean) as PillOption[],
    [options, value],
  );

  function remove(item: string) {
    onChange(value.filter((current) => current !== item));
  }

  function toggle(item: string) {
    if (value.includes(item)) {
      remove(item);
      return;
    }
    onChange([...value, item]);
  }

  return (
    <div
      id={id}
      className={cn(
        "flex min-h-8 w-full flex-wrap items-center gap-1 rounded-lg border border-input bg-transparent dark:bg-field px-1.5 py-1",
        disabled ? "opacity-50" : "",
      )}
    >
      {selected.map((option) => (
        <Badge key={option.value} variant="secondary" className="gap-1 pr-1">
          {option.label}
          <button
            type="button"
            className="rounded-full p-0.5 hover:bg-muted"
            aria-label={`Remove ${option.label}`}
            disabled={disabled}
            onClick={() => remove(option.value)}
          >
            <HiOutlineXMark aria-hidden className="size-3" />
          </button>
        </Badge>
      ))}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button type="button" size="xs" variant="ghost" disabled={disabled || options.length === 0}>
            {placeholder}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="max-h-56 w-56 overflow-y-auto">
          {options.length === 0 ? (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">No people to add.</p>
          ) : (
            options.map((option) => (
              <label
                key={option.value}
                className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
              >
                <input
                  type="checkbox"
                  checked={value.includes(option.value)}
                  disabled={disabled}
                  onChange={() => toggle(option.value)}
                />
                {option.label}
              </label>
            ))
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}
