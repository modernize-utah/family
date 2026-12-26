"use client";

import { VISIBILITIES, type Visibility } from "@/server/privacy/constants";

export function VisibilitySelect({
  id,
  value,
  onChange,
  secret,
}: {
  id: string;
  value: string;
  onChange: (value: Visibility) => void;
  secret?: boolean;
}) {
  return (
    <select
      id={id}
      className="h-9 rounded-md border bg-background px-2 text-sm"
      value={value}
      onChange={(event) => onChange(event.target.value as Visibility)}
    >
      {VISIBILITIES.filter((visibility) => !(secret && visibility === "public")).map((visibility) => (
        <option key={visibility} value={visibility}>
          {visibility}
        </option>
      ))}
    </select>
  );
}
