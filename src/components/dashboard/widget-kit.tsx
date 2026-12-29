"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useId, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { WidgetSettings, WidgetType } from "@/lib/dashboard/registry";

export type DashboardContext = {
  familyId: string;
  familyPath: string;
  personId: string;
};

export type WidgetProps<T extends WidgetType> = DashboardContext & {
  settings: WidgetSettings<T>;
  /** Enters edit mode and opens this widget's settings. */
  openSettings: () => void;
};

export type SettingsProps<T extends WidgetType> = DashboardContext & {
  settings: WidgetSettings<T>;
  onChange: (patch: Partial<WidgetSettings<T>>) => void;
};

export type WidgetModule<T extends WidgetType = WidgetType> = {
  default: (props: WidgetProps<T>) => ReactNode;
  Settings?: (props: SettingsProps<T>) => ReactNode;
};

export const WidgetTitleContext = createContext<(title: string) => void>(() => {});

/** Replaces the default header title. A title the member typed still wins. */
export function useWidgetTitle(title: string | undefined) {
  const setTitle = useContext(WidgetTitleContext);
  useEffect(() => {
    setTitle(title ?? "");
  }, [setTitle, title]);
}

export function WidgetBody({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 pb-3">{children}</div>;
}

export function WidgetMessage({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return (
    <div
      className={`flex min-h-0 flex-1 flex-col items-center justify-center gap-2 overflow-y-auto px-3 pb-3 text-center text-sm ${error ? "text-destructive" : "text-muted-foreground"}`}
    >
      {children}
    </div>
  );
}

export function WidgetSetup({ message, action, onSetup }: { message: string; action: string; onSetup: () => void }) {
  return (
    <WidgetMessage>
      <p>{message}</p>
      <Button type="button" size="sm" variant="outline" onClick={onSetup}>
        {action}
      </Button>
    </WidgetMessage>
  );
}

type QueryLike<T> = { data: T | undefined; isError: boolean };

/** Renders loading and error states, then the loaded data. */
export function WidgetQuery<T>({
  query,
  label,
  children,
}: {
  query: QueryLike<T>;
  label: string;
  children: (data: T) => ReactNode;
}) {
  if (query.data !== undefined) {
    return <>{children(query.data)}</>;
  }
  return query.isError ? (
    <WidgetMessage error>{label} could not be loaded.</WidgetMessage>
  ) : (
    <WidgetMessage>Loading…</WidgetMessage>
  );
}

export function WidgetLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="text-primary underline underline-offset-4">
      {children}
    </Link>
  );
}

export function WidgetRow({ href, title, detail, aside }: { href: string; title: string; detail?: ReactNode; aside?: ReactNode }) {
  return (
    <Link href={href} className="-mx-2 flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{title}</span>
        {detail ? <span className="block truncate text-xs text-muted-foreground">{detail}</span> : null}
      </span>
      {aside}
    </Link>
  );
}

export function GroupHeading({ children }: { children: ReactNode }) {
  return <h3 className="pt-1 text-xs font-medium text-muted-foreground">{children}</h3>;
}

export const selectClass = "h-8 w-full rounded-lg border border-input bg-background px-2 text-sm";

export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function SelectField<V extends string>({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint?: string;
  value: V;
  options: ReadonlyArray<readonly [V, string]>;
  onChange: (value: V) => void;
}) {
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <select id={id} className={selectClass} value={value} onChange={(event) => onChange(event.target.value as V)}>
          {options.map(([option, text]) => (
            <option key={option} value={option}>
              {text}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function CheckField({ label, checked, onChange }: { label: ReactNode; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  );
}

export function CheckGroup({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      <div className="flex max-h-56 flex-col gap-2 overflow-y-auto">{children}</div>
    </fieldset>
  );
}

export function toggle<V>(list: readonly V[], value: V, on: boolean): V[] {
  return on ? [...list.filter((item) => item !== value), value] : list.filter((item) => item !== value);
}

export const RANGE_OPTIONS = [
  ["day", "Today"],
  ["week", "This week"],
] as const;
