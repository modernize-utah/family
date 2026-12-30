"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { groupBySection, InfoTypeIcon } from "@/components/member-info/info-display";
import { Check, Field, InfoFieldInput, Select, type FormValue } from "@/components/member-info/info-field-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { VisibilitySelect } from "@/components/visibility-select";
import { draftInfoType, useSaveInfoType } from "@/hooks/use-member-info";
import {
  definitionHasSecure,
  FIELD_TYPE_LABELS,
  FIELD_TYPES,
  INFO_CATEGORIES,
  INFO_CATEGORY_LABELS,
  INFO_ICONS,
  isChoiceType,
  uniqueInfoKey,
  type FieldType,
  type InfoCategory,
  type InfoDefinition,
  type InfoField,
  type InfoIcon,
  type InfoOption,
} from "@/lib/member-info/dsl";

type Row = { uid: number; field: InfoField; before?: InfoField; choices: string };
let nextUid = 1;

const choiceText = (options: InfoOption[] = []) => options.filter((o) => !o.deprecated).map((o) => o.label).join(", ");

function toOptions(text: string, before: InfoOption[] = []): InfoOption[] {
  const labels = [...new Set(text.split(",").map((s) => s.trim()).filter(Boolean))];
  const kept = before.map((o) => (labels.includes(o.label) && !o.deprecated ? o : { ...o, deprecated: true }));
  const taken = kept.map((o) => o.value);
  const added = labels
    .filter((label) => !kept.some((o) => o.label === label && !o.deprecated))
    .map((label) => {
      const value = uniqueInfoKey(label, taken, "choice");
      taken.push(value);
      return { value, label };
    });
  return [...kept, ...added];
}

const toRows = (d: InfoDefinition, base?: InfoDefinition): Row[] =>
  d.fields.map((field) => ({ uid: nextUid++, field, before: base?.fields.find((f) => f.key === field.key), choices: choiceText(field.options) }));

const clean = <T extends object>(o: T): T => JSON.parse(JSON.stringify(o));

export function TypePreview({ definition }: { definition: InfoDefinition }) {
  const [values, setValues] = useState<Record<string, FormValue>>({});
  return (
    <div className="flex flex-col gap-4 rounded-lg border p-4">
      <p className="flex items-center gap-2 font-medium"><InfoTypeIcon icon={definition.icon} /> {definition.label}</p>
      <Field id="preview-name" label={definition.commonFields?.name?.label ?? "Name"} required>
        <Input id="preview-name" placeholder={definition.commonFields?.name?.placeholder} />
      </Field>
      {groupBySection(definition).map((g) => (
        <div key={g.key} className="grid gap-3 sm:grid-cols-2">
          {g.label ? <p className="text-sm font-semibold sm:col-span-2">{g.label}</p> : null}
          {g.fields.map((f) => (
            <InfoFieldInput key={f.key} field={f} value={values[f.key]} members={[]} entries={[]} onChange={(v) => setValues((all) => ({ ...all, [f.key]: v }))} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function TypeBuilder({ familyId, base, start, onClose }: { familyId: string; base?: InfoDefinition; start?: InfoDefinition; onClose: () => void }) {
  const save = useSaveInfoType(familyId);
  const initial: InfoDefinition = base
    ? { ...base, version: base.version + 1, changelog: undefined }
    : (start ?? { dslVersion: 1, key: "new_type", version: 1, label: "", category: "other", icon: "info", defaultVisibility: "immediate", fields: [] });
  const [meta, setMeta] = useState<InfoDefinition>(initial);
  const [rows, setRows] = useState<Row[]>(() => toRows(initial, base));
  const [mode, setMode] = useState<"form" | "json" | "preview">("form");
  const [json, setJson] = useState("");
  const [preview, setPreview] = useState<InfoDefinition | null>(null);
  const [error, setError] = useState<string | null>(null);

  function assemble(): InfoDefinition {
    const taken = rows.filter((r) => r.before).map((r) => r.field.key);
    const fields = rows.map(({ field, before, choices }, order) => {
      const key = before ? before.key : uniqueInfoKey(field.key || field.label, taken);
      taken.push(key);
      const next: InfoField = { ...field, key, order };
      if (isChoiceType(field.type)) next.options = toOptions(choices, before?.options);
      else delete next.options;
      if (next.secure) {
        delete next.summary;
        delete next.default;
      }
      if (!next.help) delete next.help;
      return next;
    });
    const { key, ...rest } = meta;
    const out = { ...rest, fields, ...(base || start || key !== "new_type" ? { key } : {}) } as InfoDefinition;
    if (!out.description) delete out.description;
    if (!out.changelog) delete out.changelog;
    if (out.defaultVisibility === "public" && definitionHasSecure(out)) out.defaultVisibility = "immediate";
    return clean(out);
  }

  function current(): unknown {
    if (mode !== "json") return assemble();
    try {
      return JSON.parse(json);
    } catch {
      throw new Error("That JSON could not be read");
    }
  }

  async function switchTo(next: typeof mode) {
    if (next === mode) return;
    setError(null);
    try {
      if (next === "json") {
        setJson(JSON.stringify(assemble(), null, 2));
      } else if (mode === "json" || next === "preview") {
        const { definition } = await draftInfoType(current(), base?.key);
        setMeta(definition);
        setRows(toRows(definition, base));
        setPreview(definition);
      }
      setMode(next);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await save.mutateAsync({ key: base?.key ?? null, definition: current() });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const patch = (uid: number, change: Partial<InfoField>, choices?: string) =>
    setRows((all) => all.map((r) => (r.uid === uid ? { ...r, field: { ...r.field, ...change }, choices: choices ?? r.choices } : r)));
  const move = (i: number, by: number) =>
    setRows((all) => {
      const copy = [...all];
      [copy[i], copy[i + by]] = [copy[i + by], copy[i]];
      return copy;
    });
  const setCommon = (key: "name" | "contact" | "website" | "description" | "image", change: Record<string, unknown>) =>
    setMeta((m) => {
      const merged = Object.fromEntries(Object.entries({ ...m.commonFields?.[key], ...change }).filter(([, v]) => v !== undefined && v !== "" && v !== false));
      const commonFields = { ...m.commonFields, [key]: merged };
      if (!Object.keys(merged).length) delete commonFields[key];
      return { ...m, commonFields };
    });

  return (
    <Modal
      open
      size="large"
      onOpenChange={(open) => !open && !save.isPending && onClose()}
      onSubmit={(e) => void onSubmit(e)}
      header={
        <ModalHeader
          title={base ? `${base.label}: version ${base.version + 1}` : "New information type"}
          description={base ? "Add fields or retire old ones. Existing entries keep their current version until someone updates them." : "Describe what to record. Every entry already has a name, description, website, image, and main contact."}
        />
      }
      content={
        <ModalContent className="gap-4">
          <div className="flex gap-1" role="tablist">
            {([["form", "Builder"], ["json", "JSON"], ["preview", "Preview"]] as const).map(([id, label]) => (
              <Button key={id} type="button" role="tab" aria-selected={mode === id} size="sm" variant={mode === id ? "secondary" : "ghost"} onClick={() => void switchTo(id)}>
                {label}
              </Button>
            ))}
          </div>
          {mode === "json" ? (
            <Textarea aria-label="Type definition JSON" className="min-h-96 font-mono text-xs" spellCheck={false} value={json} onChange={(e) => setJson(e.target.value)} />
          ) : mode === "preview" && preview ? (
            <TypePreview definition={preview} />
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field id="type-label" label="Type name" required>
                  <Input id="type-label" value={meta.label} maxLength={80} required placeholder="5K race" onChange={(e) => setMeta({ ...meta, label: e.target.value })} />
                </Field>
                <Field id="type-category" label="Category">
                  <Select id="type-category" value={meta.category} onChange={(e) => setMeta({ ...meta, category: e.target.value as InfoCategory })}>
                    {INFO_CATEGORIES.map((c) => <option key={c} value={c}>{INFO_CATEGORY_LABELS[c]}</option>)}
                  </Select>
                </Field>
                <Field id="type-description" label="Description" className="sm:col-span-2">
                  <Input id="type-description" value={meta.description ?? ""} maxLength={500} onChange={(e) => setMeta({ ...meta, description: e.target.value })} />
                </Field>
                <Field id="type-icon" label="Icon">
                  <div className="flex items-center gap-2">
                    <InfoTypeIcon icon={meta.icon} />
                    <Select id="type-icon" value={meta.icon ?? "info"} onChange={(e) => setMeta({ ...meta, icon: e.target.value as InfoIcon })}>
                      {INFO_ICONS.map((i) => <option key={i} value={i}>{i.replace("-", " ")}</option>)}
                    </Select>
                  </div>
                </Field>
                <Field id="type-visibility" label="Default visibility">
                  <VisibilitySelect id="type-visibility" value={meta.defaultVisibility ?? "immediate"} secret={rows.some((r) => r.field.secure)} onChange={(v) => setMeta({ ...meta, defaultVisibility: v })} />
                </Field>
                {base ? (
                  <Field id="type-changelog" label="What changed" className="sm:col-span-2">
                    <Input id="type-changelog" value={meta.changelog ?? ""} maxLength={500} onChange={(e) => setMeta({ ...meta, changelog: e.target.value })} />
                  </Field>
                ) : null}
              </div>

              <details className="rounded-lg border p-3">
                <summary className="cursor-pointer text-sm font-medium">Customize standard fields</summary>
                <div className="mt-3 flex flex-col gap-2">
                  {([["name", "Name"], ["contact", "Main contact"], ["website", "Website"], ["description", "Description"], ["image", "Image"]] as const).map(([key, label]) => {
                    const c = (meta.commonFields?.[key] ?? {}) as { label?: string; hidden?: boolean; secure?: boolean };
                    return (
                      <div key={key} className="flex flex-wrap items-center gap-3">
                        <span className="w-24 text-sm text-muted-foreground">{label}</span>
                        <Input className="w-44" aria-label={`Label for ${label}`} placeholder={label} value={c.label ?? ""} onChange={(e) => setCommon(key, { label: e.target.value })} />
                        {key !== "name" ? <Check checked={Boolean(c.hidden)} onChange={(v) => setCommon(key, { hidden: v, ...(v ? { required: false } : {}) })}>Hide</Check> : null}
                        {key === "image" ? <Check checked={Boolean(c.secure)} disabled={base?.commonFields?.image?.secure} onChange={(v) => setCommon(key, { secure: v })}>Secure</Check> : null}
                      </div>
                    );
                  })}
                </div>
              </details>

              <h3 className="text-sm font-semibold">Fields</h3>
              {rows.map((row, i) => {
                const { field, before, uid } = row;
                const name = field.label || `Field ${i + 1}`;
                if (field.deprecated) {
                  return (
                    <div key={uid} className="flex items-center justify-between gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
                      <span>{field.label} <Badge variant="outline">Retired</Badge></span>
                      {!before?.deprecated ? <Button type="button" size="sm" variant="ghost" onClick={() => patch(uid, { deprecated: undefined })}>Keep</Button> : null}
                    </div>
                  );
                }
                return (
                  <div key={uid} className="flex flex-col gap-3 rounded-lg border p-3">
                    <div className="flex flex-wrap gap-2">
                      <Input className="min-w-40 flex-1" aria-label={`Field ${i + 1} label`} placeholder="Field label" required maxLength={80} value={field.label} onChange={(e) => patch(uid, { label: e.target.value, ...(before ? {} : { key: "" }) })} />
                      <Select className="w-44" aria-label={`${name} datatype`} value={field.type} disabled={Boolean(before)} onChange={(e) => patch(uid, { type: e.target.value as FieldType, validation: undefined, default: undefined, entryTypes: undefined, unit: undefined })}>
                        {FIELD_TYPES.map((t) => <option key={t} value={t}>{FIELD_TYPE_LABELS[t]}</option>)}
                      </Select>
                    </div>
                    {isChoiceType(field.type) ? (
                      <Input aria-label={`${name} choices`} placeholder="Choices, separated by commas" value={row.choices} onChange={(e) => patch(uid, {}, e.target.value)} />
                    ) : null}
                    <div className="flex flex-wrap gap-2">
                      <Input className="min-w-40 flex-1" aria-label={`${name} help text`} placeholder="Help text (optional)" maxLength={300} value={field.help ?? ""} onChange={(e) => patch(uid, { help: e.target.value })} />
                      {field.type === "number" ? <Input className="w-28" aria-label={`${name} unit`} placeholder="Unit" maxLength={20} value={field.unit ?? ""} onChange={(e) => patch(uid, { unit: e.target.value || undefined })} /> : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <Check checked={Boolean(field.required)} onChange={(v) => patch(uid, { required: v || undefined })}>Required</Check>
                      <Check checked={Boolean(field.secure)} disabled={before?.secure} onChange={(v) => patch(uid, { secure: v || undefined })}>Secure</Check>
                      <Check checked={Boolean(field.summary) && !field.secure} disabled={field.secure} onChange={(v) => patch(uid, { summary: v || undefined })}>Show on card</Check>
                      <div className="ml-auto flex gap-1">
                        <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move ${name} up`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></Button>
                        <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move ${name} down`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}><ArrowDown /></Button>
                        {before ? (
                          <Button type="button" size="sm" variant="ghost" onClick={() => patch(uid, { deprecated: { inVersion: meta.version } })}>Retire</Button>
                        ) : (
                          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${name}`} onClick={() => setRows((all) => all.filter((r) => r.uid !== uid))}><Trash2 /></Button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              <Button type="button" variant="outline" className="w-fit" onClick={() => setRows((all) => [...all, { uid: nextUid++, field: { key: "", label: "", type: "text" }, choices: "" }])}>
                <Plus aria-hidden /> Add field
              </Button>
            </>
          )}
        </ModalContent>
      }
      footer={
        <ModalFooter message={error ? <p role="alert" className="text-destructive">{error}</p> : null}>
          <Button type="button" variant="secondary" disabled={save.isPending} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : base ? "Publish version" : "Create type"}</Button>
        </ModalFooter>
      }
    />
  );
}
