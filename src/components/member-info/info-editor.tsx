"use client";

import { LockOpen } from "lucide-react";
import { useState, type FormEvent } from "react";
import { groupByCategory, groupBySection, InfoTypeIcon } from "@/components/member-info/info-display";
import { Check, ContactInput, EMPTY_CONTACT, Field, InfoFieldInput, Select, type FormValue } from "@/components/member-info/info-field-input";
import { useUnlock } from "@/components/member-info/use-unlock";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { VisibilitySelect } from "@/components/visibility-select";
import { useSaveInfo } from "@/hooks/use-member-info";
import { activeFields, definitionHasSecure, type InfoDefinition } from "@/lib/member-info/dsl";
import { INFO_DESCRIPTION_MAX, INFO_NAME_MAX, type InfoEntry, type InfoList, type InfoType, type RevealedInfo } from "@/lib/member-info/types";
import { normalizeValues } from "@/lib/member-info/values";
import type { Visibility } from "@/server/privacy/constants";

export const VISIBILITY_HELP: Record<Visibility, string> = {
  private: "Only this person can see it. Parents can still see a child's entries.",
  immediate: "Immediate family and emergency contacts can see it.",
  extended: "Immediate family, extended family, and emergency contacts can see it.",
  public: "Anyone can see it on the public profile.",
};

const latest = (type: InfoType) => type.versions[type.versions.length - 1];

function defaults(definition: InfoDefinition, after = 0): Record<string, FormValue> {
  return Object.fromEntries(activeFields(definition).filter((f) => f.default !== undefined && (f.introducedIn ?? 1) > after).map((f) => [f.key, f.default]));
}

export function InfoEditor({ entry, list, types, revealed: initialReveal, startVersion, onDone, onCancel }: {
  entry: InfoEntry | null;
  list: InfoList;
  types: InfoType[];
  revealed?: RevealedInfo | null;
  startVersion?: number;
  onDone: (entry: InfoEntry, notice: string | null) => void;
  onCancel: () => void;
}) {
  const save = useSaveInfo();
  const unlock = useUnlock();
  const [typeKey, setTypeKey] = useState(entry?.typeKey ?? "");
  const [version, setVersion] = useState(startVersion ?? entry?.schemaVersion ?? 1);
  const type = types.find((t) => t.key === typeKey);
  const choices = entry
    ? (type && entry.latestVersion > entry.schemaVersion
        ? type.versions.filter((v) => v.version >= entry.schemaVersion)
        : [entry.definition])
    : (type?.versions ?? []);
  const definition = choices.find((v) => v.version === version) ?? choices[choices.length - 1];

  const [name, setName] = useState(entry?.name ?? "");
  const [description, setDescription] = useState(entry?.description ?? "");
  const [website, setWebsite] = useState(entry?.website ?? "");
  const [contact, setContact] = useState(entry?.contact ?? EMPTY_CONTACT);
  const [values, setValues] = useState<Record<string, FormValue>>(() =>
    entry ? { ...defaults(definition, entry.schemaVersion), ...entry.values, ...initialReveal?.values } : {},
  );
  const [revealed, setRevealed] = useState(initialReveal ?? null);
  const [visibility, setVisibility] = useState<Visibility>(entry?.visibility ?? "immediate");
  const [memberCanEdit, setMemberCanEdit] = useState(entry?.memberCanEdit ?? true);
  const [image, setImage] = useState<File | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  if (!definition) {
    return (
      <Modal
        open
        size="large"
        onOpenChange={(open) => !open && onCancel()}
        header={<ModalHeader title="Add important info" description="What would you like to record?" />}
        content={
          <ModalContent>
            {groupByCategory(types.filter((t) => !t.archived), latest).map((group) => (
              <section key={group.category} className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group.label}</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {group.items.map((t) => {
                    const d = latest(t);
                    return (
                      <button
                        key={t.key}
                        type="button"
                        className="flex items-start gap-3 rounded-lg border p-3 text-left hover:bg-muted"
                        onClick={() => {
                          setTypeKey(t.key);
                          setVersion(d.version);
                          setValues(defaults(d));
                          setVisibility(d.defaultVisibility ?? "immediate");
                        }}
                      >
                        <InfoTypeIcon icon={d.icon} className="mt-0.5 text-muted-foreground" />
                        <span>
                          <span className="block text-sm font-medium">{d.label}</span>
                          {d.description ? <span className="block text-xs text-muted-foreground">{d.description}</span> : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </ModalContent>
        }
      />
    );
  }

  const common = definition.commonFields ?? {};
  const locked = (key: string) => Boolean(entry?.secureFields.includes(key)) && !revealed;
  const imageLocked = Boolean(entry?.imageSecure) && !revealed;
  const hasSecrets = definitionHasSecure(definition);
  const shownVisibility = hasSecrets && visibility === "public" ? "immediate" : visibility;
  const canLock = entry ? entry.canManage && entry.managedByFamily : list.canManage;
  const upgrading = Boolean(entry && definition.version !== entry.schemaVersion);
  const dropped = entry && upgrading ? entry.definition.fields.filter((f) => entry.values[f.key] !== undefined && definition.fields.find((n) => n.key === f.key)?.deprecated) : [];
  const others = list.entries.filter((e) => e.lineageId !== entry?.lineageId);

  function doReveal() {
    if (!entry) return;
    void unlock.reveal(entry.id, (r) => {
      setRevealed(r);
      setValues((v) => ({ ...v, ...r.values }));
    }, setError);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const payload: Record<string, unknown> = {};
      for (const f of activeFields(definition)) {
        if (locked(f.key)) continue;
        const value = values[f.key] ?? null;
        if (revealed && f.secure && JSON.stringify(value) === JSON.stringify(revealed.values[f.key])) continue;
        payload[f.key] = value;
      }
      normalizeValues(definition, payload, { previous: { ...entry?.values, ...revealed?.values }, deferSecure: true });
      if (common.image?.required && !(image || (image === undefined && entry?.hasImage))) throw new Error(`${common.image.label ?? "Image"} is required`);
      const result = await save.mutateAsync({
        id: entry?.id ?? null,
        image,
        input: {
          ...(entry ? {} : { personId: list.personId, typeKey }),
          schemaVersion: definition.version,
          name,
          description,
          website,
          contact,
          values: payload,
          visibility: shownVisibility,
          ...(canLock ? { memberCanEdit } : {}),
        },
      });
      onDone(result.entry, result.imageError ? `Saved, but the image was not: ${result.imageError}` : null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "This could not be saved");
    }
  }

  return (
    <>
      <Modal
        open
        size="large"
        onOpenChange={(open) => !open && !save.isPending && onCancel()}
        onSubmit={(e) => void onSubmit(e)}
        header={<ModalHeader title={entry ? `Edit ${entry.name}` : `Add ${definition.label}`} description={definition.description} />}
        content={
          <ModalContent className="gap-5">
            {choices.length > 1 ? (
              <Field
                id="info-version"
                label="Version"
                help={upgrading ? `Saving moves this entry to version ${definition.version} and keeps the current one in history.${dropped.length ? ` No longer used: ${dropped.map((f) => f.label).join(", ")}.` : ""}` : definition.changelog}
              >
                <Select
                  id="info-version"
                  value={definition.version}
                  onChange={(e) => {
                    const next = choices.find((v) => v.version === Number(e.target.value))!;
                    setVersion(next.version);
                    setValues((v) => ({ ...defaults(next, entry?.schemaVersion ?? 0), ...v }));
                  }}
                >
                  {[...choices].reverse().map((v) => (
                    <option key={v.version} value={v.version}>
                      Version {v.version}{v.version === choices[choices.length - 1].version ? " (latest)" : ""}{v.version === entry?.schemaVersion ? " (current)" : ""}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="info-name" label={common.name?.label ?? "Name"} help={common.name?.help} required className="sm:col-span-2">
                <Input id="info-name" value={name} maxLength={INFO_NAME_MAX} placeholder={common.name?.placeholder} required autoFocus={!entry} onChange={(e) => setName(e.target.value)} />
              </Field>
            </div>

            {groupBySection(definition).map((group) => (
              <fieldset key={group.key} className="flex flex-col gap-3">
                {group.label ? <legend className="mb-3 text-sm font-semibold">{group.label}</legend> : null}
                <div className="grid gap-4 sm:grid-cols-2">
                  {group.fields.map((f) =>
                    locked(f.key) ? (
                      <Field key={f.key} label={f.label} secure>
                        <Button type="button" variant="outline" className="justify-start" onClick={doReveal} aria-label={`Unlock ${f.label}`}>
                          <LockOpen aria-hidden /> Unlock to edit
                        </Button>
                      </Field>
                    ) : (
                      <InfoFieldInput key={f.key} field={f} value={values[f.key]} members={list.members} entries={others} onChange={(v) => setValues((all) => ({ ...all, [f.key]: v }))} />
                    ),
                  )}
                </div>
              </fieldset>
            ))}

            <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
              {!common.contact?.hidden ? (
                <Field id="info-contact" label={common.contact?.label ?? "Main contact"} help={common.contact?.help} required={common.contact?.required} className="sm:col-span-2">
                  <ContactInput id="info-contact" label={common.contact?.label ?? "Main contact"} value={contact} onChange={setContact} />
                </Field>
              ) : null}
              {!common.website?.hidden ? (
                <Field id="info-website" label={common.website?.label ?? "Website"} help={common.website?.help} required={common.website?.required} className="sm:col-span-2">
                  <Input id="info-website" inputMode="url" value={website} placeholder={common.website?.placeholder ?? "example.com"} onChange={(e) => setWebsite(e.target.value)} />
                </Field>
              ) : null}
              {!common.description?.hidden ? (
                <Field id="info-description" label={common.description?.label ?? "Description"} help={common.description?.help} required={common.description?.required} className="sm:col-span-2">
                  <Textarea id="info-description" value={description} maxLength={INFO_DESCRIPTION_MAX} placeholder={common.description?.placeholder} onChange={(e) => setDescription(e.target.value)} />
                </Field>
              ) : null}
              {!common.image?.hidden ? (
                <Field id="info-image" label={common.image?.label ?? "Image"} secure={common.image?.secure} required={common.image?.required} help={common.image?.help ?? "JPEG, PNG, or WebP up to 2 MB."} className="sm:col-span-2">
                  {imageLocked ? (
                    <Button type="button" variant="outline" className="w-fit" onClick={doReveal}><LockOpen aria-hidden /> Unlock to change</Button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        id="info-image"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="max-w-sm"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file && file.size > 2 * 1024 * 1024) {
                            setError("Image must be 2 MB or smaller");
                            e.target.value = "";
                            return;
                          }
                          setImage(file);
                        }}
                      />
                      {entry?.hasImage && image === undefined ? (
                        <Button type="button" variant="ghost" size="sm" onClick={() => setImage(null)}>Remove current image</Button>
                      ) : null}
                      {image === null ? <span className="text-sm text-muted-foreground">The image will be removed.</span> : null}
                    </div>
                  )}
                </Field>
              ) : null}
            </div>

            <div className="flex flex-col gap-3 border-t pt-4">
              <Field id="info-visibility" label="Who can see this" help={VISIBILITY_HELP[shownVisibility]} className="max-w-sm">
                <VisibilitySelect id="info-visibility" value={shownVisibility} secret={hasSecrets} onChange={setVisibility} />
              </Field>
              {canLock ? <Check checked={memberCanEdit} onChange={setMemberCanEdit}>Allow this member to edit this entry</Check> : null}
            </div>
          </ModalContent>
        }
        footer={
          <ModalFooter message={error ? <p role="alert" className="text-destructive">{error}</p> : null}>
            {!entry ? <Button type="button" variant="ghost" className="mr-auto" onClick={() => setTypeKey("")}>Change type</Button> : null}
            <Button type="button" variant="secondary" disabled={save.isPending} onClick={onCancel}>Cancel</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button>
          </ModalFooter>
        }
      />
      {unlock.dialog}
    </>
  );
}
