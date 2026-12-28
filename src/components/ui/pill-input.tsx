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
  const remaining = options.filter((option) => !value.includes(option.value));

  function remove(item: string) {
    onChange(value.filter((current) => current !== item));
  }

  function add(item: string) {
    if (!value.includes(item)) {
      onChange([...value, item]);
    }
    setOpen(false);
  }

  return (
    <div
      id={id}
      className={cn(
        "flex min-h-8 w-full flex-wrap items-center gap-1 rounded-lg border border-input bg-transparent px-1.5 py-1",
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
          <Button type="button" size="xs" variant="ghost" disabled={disabled || remaining.length === 0}>
            {placeholder}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="max-h-56 overflow-y-auto">
          {remaining.length === 0 ? (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">Everyone is already added.</p>
          ) : (
            remaining.map((option) => (
              <button
                key={option.value}
                type="button"
                className="flex w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
                onClick={() => add(option.value)}
              >
                {option.label}
              </button>
            ))
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}
