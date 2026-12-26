"use client";

import { VALUE_KIND_LABELS, VALUE_KINDS, type ValueKind } from "@/server/privacy/constants";

export function ValueKindSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: ValueKind) => void;
}) {
  return (
    <select
      id={id}
      className="h-9 rounded-md border bg-background px-2 text-sm"
      value={value}
      onChange={(event) => onChange(event.target.value as ValueKind)}
    >
      {VALUE_KINDS.map((kind) => (
        <option key={kind} value={kind}>
          {VALUE_KIND_LABELS[kind]}
        </option>
      ))}
    </select>
  );
}
