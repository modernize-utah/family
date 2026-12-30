"use client";

import { Lock } from "lucide-react";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { InfoField } from "@/lib/member-info/dsl";
import type { InfoEntry, InfoPerson } from "@/lib/member-info/types";
import { formatDuration, type InfoAddress, type InfoContact, type InfoValue } from "@/lib/member-info/values";
import { cn } from "@/lib/utils";

export type FormValue = InfoValue | undefined;

export function Select({ className, ...props }: React.ComponentProps<"select">) {
  return <select className={cn("h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm", className)} {...props} />;
}

export function Field({ id, label, help, required, secure, children, className }: {
  id?: string; label: string; help?: string; required?: boolean; secure?: boolean; children: React.ReactNode; className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <Label htmlFor={id}>
        {label}
        {required ? <span className="text-destructive" aria-hidden>*</span> : null}
        {secure ? <Lock className="size-3.5 text-muted-foreground" aria-label="Secure" /> : null}
      </Label>
      {children}
      {help ? <p className="text-xs text-muted-foreground">{help}</p> : null}
    </div>
  );
}

export function Check({ checked, onChange, disabled, children }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <label className={cn("flex items-center gap-2 text-sm", disabled && "opacity-60")}>
      <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

export const EMPTY_CONTACT: InfoContact = { name: "", phone: "", email: "" };

export function ContactInput({ id, label, value, onChange }: { id: string; label: string; value: InfoContact; onChange: (v: InfoContact) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      <Input id={id} aria-label={`${label} name`} placeholder="Name" value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} />
      <Input type="tel" aria-label={`${label} phone`} placeholder="Phone" value={value.phone} onChange={(e) => onChange({ ...value, phone: e.target.value })} />
      <Input type="email" aria-label={`${label} email`} placeholder="Email" value={value.email} onChange={(e) => onChange({ ...value, email: e.target.value })} />
    </div>
  );
}

const ADDRESS_INPUTS: Array<[keyof InfoAddress, string, string]> = [
  ["line1", "Street address", "sm:col-span-4"],
  ["line2", "Apt, suite", "sm:col-span-2"],
  ["city", "City", "sm:col-span-2"],
  ["region", "State", "sm:col-span-1"],
  ["postalCode", "ZIP", "sm:col-span-1"],
  ["country", "Country", "sm:col-span-2"],
];

function ListInput({ id, value, onChange, placeholder }: { id: string; value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [text, setText] = useState(value.join("\n"));
  return (
    <Textarea
      id={id}
      rows={3}
      value={text}
      placeholder={placeholder ?? "One per line"}
      onChange={(e) => {
        setText(e.target.value);
        onChange(e.target.value.split("\n").map((s) => s.trim()).filter(Boolean));
      }}
    />
  );
}

export const isWideField = (field: InfoField) => ["long_text", "address", "contact", "list", "multi_select"].includes(field.type);

export function InfoFieldInput({ field, value, onChange, members, entries }: {
  field: InfoField; value: FormValue; onChange: (v: FormValue) => void; members: InfoPerson[]; entries: InfoEntry[];
}) {
  const id = `info-${field.key}`;
  const text = value === undefined ? "" : String(value);
  const options = (field.options ?? []).filter((o) => !o.deprecated || o.value === value || (Array.isArray(value) && value.includes(o.value)));
  const input = (props: React.ComponentProps<"input">) => (
    <Input id={id} value={text} placeholder={field.placeholder} autoComplete={field.secure ? "off" : undefined} onChange={(e) => onChange(e.target.value)} {...props} />
  );
  const picker = (choices: Array<{ value: string; label: string }>) => (
    <Select id={id} value={text} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose…</option>
      {text && !choices.some((c) => c.value === text) ? <option value={text}>Unavailable</option> : null}
      {choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
    </Select>
  );

  let control: React.ReactNode;
  switch (field.type) {
    case "long_text":
      control = <Textarea id={id} value={text} placeholder={field.placeholder} maxLength={field.validation?.maxLength ?? 4000} onChange={(e) => onChange(e.target.value)} />;
      break;
    case "number":
    case "currency":
      control = input({ type: "number", step: field.validation?.integer ? 1 : "any", min: field.validation?.min, max: field.validation?.max });
      break;
    case "boolean":
      control = (
        <Select id={id} value={text} onChange={(e) => onChange(e.target.value === "" ? undefined : e.target.value === "true")}>
          <option value="">Choose…</option>
          <option value="true">Yes</option>
          <option value="false">No</option>
        </Select>
      );
      break;
    case "date":
    case "time":
    case "email":
    case "url":
      control = input({ type: field.type === "url" ? "text" : field.type, inputMode: field.type === "url" ? "url" : undefined });
      break;
    case "datetime":
      control = input({ type: "datetime-local" });
      break;
    case "phone":
      control = input({ type: "tel" });
      break;
    case "duration":
      control = input({ value: typeof value === "number" ? formatDuration(value) : text, placeholder: field.placeholder ?? "mm:ss" });
      break;
    case "select":
      control = picker(options);
      break;
    case "multi_select": {
      const chosen = Array.isArray(value) ? value : [];
      control = (
        <div id={id} role="group" aria-label={field.label} className="flex flex-wrap gap-1.5">
          {options.map((o) => {
            const on = chosen.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                aria-pressed={on}
                onClick={() => onChange(on ? chosen.filter((v) => v !== o.value) : [...chosen, o.value])}
                className={cn("rounded-full border px-3 py-1 text-sm", on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}
              >
                {o.label}
              </button>
            );
          })}
        </div>
      );
      break;
    }
    case "list":
      control = <ListInput id={id} value={Array.isArray(value) ? value : []} onChange={onChange} placeholder={field.placeholder} />;
      break;
    case "contact":
      control = <ContactInput id={id} label={field.label} value={{ ...EMPTY_CONTACT, ...(value as InfoContact | undefined) }} onChange={onChange} />;
      break;
    case "address": {
      const address: InfoAddress = { line1: "", line2: "", city: "", region: "", postalCode: "", country: "", ...(value as InfoAddress | undefined) };
      control = (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
          {ADDRESS_INPUTS.map(([part, label, span], i) => (
            <Input
              key={part}
              id={i === 0 ? id : undefined}
              aria-label={`${field.label}: ${label}`}
              placeholder={label}
              className={cn(i === 0 && "col-span-2", span)}
              value={address[part]}
              onChange={(e) => onChange({ ...address, [part]: e.target.value })}
            />
          ))}
        </div>
      );
      break;
    }
    case "member":
      control = picker(members.map((m) => ({ value: m.personId, label: m.name })));
      break;
    case "entry":
      control = picker(
        entries.filter((e) => !field.entryTypes?.length || field.entryTypes.includes(e.typeKey)).map((e) => ({ value: e.lineageId, label: e.name })),
      );
      break;
    default:
      control = input({ maxLength: field.validation?.maxLength ?? 300 });
  }

  return (
    <Field
      id={id}
      label={field.unit && field.type === "number" ? `${field.label} (${field.unit})` : field.label}
      help={field.help}
      required={field.required}
      secure={field.secure}
      className={isWideField(field) ? "sm:col-span-2" : undefined}
    >
      {control}
    </Field>
  );
}
