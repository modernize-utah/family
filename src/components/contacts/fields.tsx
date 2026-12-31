"use client";

import { useId, type ComponentProps, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ContactAddress } from "@/lib/contacts/types";
import { cn } from "@/lib/utils";

export const errorText = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong. Try again.");

export function ErrorText({ children }: { children: ReactNode }) {
  return children ? (
    <p role="alert" className="text-sm text-destructive">
      {children}
    </p>
  ) : null;
}

export function Field({ label, value, onValue, ...props }: Omit<ComponentProps<typeof Input>, "onChange" | "value"> & { label: string; value: string; onValue: (v: string) => void }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(e) => onValue(e.target.value)} {...props} />
    </div>
  );
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn("h-8 min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm", className)} {...props} />;
}

export function SelectField({ label, ...props }: ComponentProps<"select"> & { label: string }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select id={id} {...props} />
    </div>
  );
}

export function Check({ label, checked, onCheck, disabled }: { label: ReactNode; checked: boolean; onCheck: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" className="size-4 shrink-0" checked={checked} disabled={disabled} onChange={(e) => onCheck(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export const BLANK_ADDRESS: ContactAddress = { label: "Home", line1: "", line2: "", city: "", region: "", postalCode: "", country: "" };

export function AddressFields({ value, onChange, withLabel = true }: { value: ContactAddress; onChange: (a: ContactAddress) => void; withLabel?: boolean }) {
  const field = (key: keyof ContactAddress, label: string, autoComplete: string) => (
    <Field label={label} value={value[key]} autoComplete={withLabel ? "off" : autoComplete} onValue={(v) => onChange({ ...value, [key]: v })} />
  );
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {withLabel ? field("label", "Address label", "off") : null}
      {field("line1", "Street address", "address-line1")}
      {field("line2", "Address line 2", "address-line2")}
      {field("city", "City", "address-level2")}
      {field("region", "State or province", "address-level1")}
      {field("postalCode", "Postal code", "postal-code")}
      {field("country", "Country", "country-name")}
    </div>
  );
}
