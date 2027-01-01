"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BIRTH_MONTHS, composeBirthDate, parseBirthDateParts } from "@/lib/birth-date";

export function BirthDateFields({
  idPrefix = "",
  value,
  onChange,
}: {
  idPrefix?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const parsed = parseBirthDateParts(value);
  const [year, setYear] = useState(parsed.year);
  const [month, setMonth] = useState(parsed.month);
  const [day, setDay] = useState(parsed.day);
  const yearId = idPrefix ? `${idPrefix}BirthYear` : "birthYear";
  const monthId = idPrefix ? `${idPrefix}BirthMonth` : "birthMonth";
  const dayId = idPrefix ? `${idPrefix}BirthDay` : "birthDay";

  function update(next: { year?: string; month?: string; day?: string }) {
    const parts = {
      year: next.year ?? year,
      month: next.month ?? month,
      day: next.day ?? day,
    };
    setYear(parts.year);
    setMonth(parts.month);
    setDay(parts.day);
    onChange(composeBirthDate(parts) ?? "");
  }

  return (
    <div className="grid gap-3 md:grid-cols-3">
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor={yearId}>Year of birth</Label>
        <Input
          id={yearId}
          inputMode="numeric"
          maxLength={4}
          placeholder="1970"
          value={year}
          onChange={(event) => update({ year: event.target.value.replace(/\D/g, "").slice(0, 4) })}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor={monthId}>Month of birth</Label>
        <select
          id={monthId}
          className="h-8 min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm"
          value={month}
          onChange={(event) => update({ month: event.target.value })}
        >
          <option value="">Month</option>
          {BIRTH_MONTHS.map((label, index) => (
            <option key={label} value={String(index + 1).padStart(2, "0")}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor={dayId}>Day of birth</Label>
        <Input
          id={dayId}
          inputMode="numeric"
          maxLength={2}
          placeholder="12"
          value={day}
          onChange={(event) => update({ day: event.target.value.replace(/\D/g, "").slice(0, 2) })}
        />
      </div>
    </div>
  );
}
