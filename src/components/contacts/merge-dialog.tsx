"use client";

import { useId, useState, type ReactNode } from "react";
import { AddressFields, Check, ErrorText, SelectField } from "@/components/contacts/fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { ADDRESS_MAX_PER_PERSON } from "@/lib/addresses";
import { combinedNotes, defaultMerge, effectiveChanges, fieldsFor, MERGE_LABELS, newAddresses, offeredValues, sameValue, validateMerge, type MergeChanges, type MergeField, type MergeRules } from "@/lib/contacts/merge";
import { addressKey, missingAddressFields } from "@/lib/contacts/normalize";
import type { ContactAddress, ContactDetails } from "@/lib/contacts/types";
import { cn } from "@/lib/utils";

export type MergeTarget = { id: string; label: string; name: string; existing: ContactDetails; rules: MergeRules; locked?: string };

type AddressRow = { address: ContactAddress; on: boolean; editing: boolean };
export type MergeDraft = { choices: MergeChanges; addresses: AddressRow[] };

const addressText = (a: ContactAddress) => [a.line1, a.line2, a.city, a.region, a.postalCode, a.country].filter(Boolean).join(", ");

type Option = { value: string; source: string; label?: string };

function Choice({ name, label, options, value, onChange, disabled }: { name: string; label: string; options: Option[]; value: string; onChange: (v: string) => void; disabled: boolean }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((o, i) => {
          const checked = o.value === value;
          return (
            <label
              key={o.source}
              className={cn(
                "flex min-w-0 items-start gap-2 rounded-lg border p-2.5 text-sm",
                !disabled && "cursor-pointer",
                checked && !disabled && "border-primary bg-primary/5 ring-1 ring-primary",
                i === 2 && "sm:col-span-2",
              )}
            >
              {disabled ? null : <input type="radio" className="mt-0.5 size-4 shrink-0" name={name} checked={checked} onChange={() => onChange(o.value)} />}
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-xs text-muted-foreground">{o.source}</span>
                <span className={cn("break-words whitespace-pre-wrap", !o.value && !o.label && "text-muted-foreground")}>{o.label ?? (o.value || "Empty")}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function MergeDialog({
  incoming,
  targets,
  initialTargetId,
  initialDraft,
  existingLabel,
  note,
  onConfirm,
  onClose,
}: {
  incoming: ContactDetails;
  targets: MergeTarget[];
  initialTargetId: string;
  initialDraft?: MergeDraft;
  existingLabel: string;
  note?: ReactNode;
  onConfirm: (targetId: string, changes: MergeChanges, draft: MergeDraft) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [targetId, setTargetId] = useState(initialTargetId);
  const target = targets.find((t) => t.id === targetId) ?? targets[0];
  const { existing, rules, locked } = target;
  const [choices, setChoices] = useState<MergeChanges>(() => initialDraft?.choices ?? defaultMerge(existing, incoming, rules));
  const [addresses, setAddresses] = useState<AddressRow[]>(() => initialDraft?.addresses ?? startAddresses(target));

  function startAddresses(t: MergeTarget): AddressRow[] {
    const picked = new Set((defaultMerge(t.existing, incoming, t.rules).addresses ?? []).map(addressKey));
    return newAddresses(t.existing.addresses, incoming.addresses).map((address) => ({ address, on: picked.has(addressKey(address)), editing: missingAddressFields(address).length > 0 }));
  }

  function switchTarget(next: string) {
    const t = targets.find((x) => x.id === next)!;
    setTargetId(next);
    setChoices(defaultMerge(t.existing, incoming, t.rules));
    setAddresses(startAddresses(t));
  }

  const offered = offeredValues(existing, incoming, rules);
  const fields = fieldsFor(rules);
  const differs = fields.filter((f) => offered[f] && !sameValue(f, offered[f], existing[f]));
  const same = fields.filter((f) => existing[f] && !differs.includes(f));
  const showDeceased = rules.directory && incoming.deceased !== existing.deceased;
  const valueOf = (f: MergeField) => choices[f] ?? existing[f];
  const changes = effectiveChanges(existing, { ...choices, addresses: addresses.filter((a) => a.on).map((a) => a.address) }, rules);
  const checked = validateMerge(existing, changes, rules);
  const problem = typeof checked === "string" ? checked : "";
  const count = Object.keys(changes).filter((k) => k !== "addresses").length + (changes.addresses?.length ?? 0);

  function choose(f: MergeField, value: string) {
    const next: Record<string, unknown> = { ...choices, [f]: value };
    // The same email can sit in only one slot.
    if (f === "email" && value && value === valueOf("altEmail")) delete next.altEmail;
    if (f === "altEmail" && value && value === valueOf("email")) delete next.email;
    setChoices(next as MergeChanges);
  }

  function takeAll(side: "existing" | "incoming") {
    if (side === "existing") {
      setChoices({});
      setAddresses(addresses.map((a) => ({ ...a, on: false })));
      return;
    }
    const all: Record<string, unknown> = Object.fromEntries(differs.map((f) => [f, offered[f]]));
    if (all.email && all.email === all.altEmail) delete all.altEmail;
    if (showDeceased) all.deceased = incoming.deceased;
    setChoices(all as MergeChanges);
    const room = ADDRESS_MAX_PER_PERSON - existing.addresses.length;
    setAddresses(addresses.map((a, i) => ({ ...a, on: i < room })));
  }

  const setAddress = (i: number, patch: Partial<(typeof addresses)[number]>) => setAddresses(addresses.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  const nothing = !differs.length && !showDeceased && !addresses.length;

  return (
    <Modal
      open
      size="large"
      maskBackground
      onOpenChange={(open) => !open && onClose()}
      header={
        <ModalHeader
          title={locked ? `Compare with ${target.name}` : `Merge with ${target.name}`}
          description={locked || "Choose the value to keep for each field. Nothing is saved until you import."}
        />
      }
      content={
        <ModalContent className="gap-4">
          {targets.length > 1 ? (
            <SelectField label="Possible duplicate" value={target.id} onChange={(e) => switchTarget(e.target.value)}>
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </SelectField>
          ) : null}
          {note ? <p className="text-sm text-muted-foreground">{note}</p> : null}
          {rules.lockEmail && !locked && incoming.email && ![existing.email, existing.altEmail].includes(incoming.email) ? (
            <p className="text-sm text-muted-foreground">A household member&apos;s main email stays as it is. You can keep the imported one as the alternate email.</p>
          ) : null}
          {nothing ? <p className="text-sm text-muted-foreground">The imported entry has no new details.</p> : null}
          {!nothing && !locked ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => takeAll("existing")}>
                Keep all {existingLabel.toLowerCase()}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => takeAll("incoming")}>
                Use all imported
              </Button>
            </div>
          ) : null}
          {differs.map((f) => {
            const both = f === "notes" ? combinedNotes(existing.notes, offered.notes) : "";
            const options: Option[] = [
              { value: existing[f], source: existingLabel },
              { value: offered[f], source: "Imported" },
            ];
            if (!locked && both && both !== existing.notes && both !== offered.notes) options.push({ value: both, source: "Keep both" });
            return <Choice key={f} name={`${id}-${f}`} label={MERGE_LABELS[f]} options={options} value={valueOf(f)} disabled={Boolean(locked)} onChange={(v) => choose(f, v)} />;
          })}
          {showDeceased ? (
            <Choice
              name={`${id}-deceased`}
              label={MERGE_LABELS.deceased}
              options={[
                { value: String(existing.deceased), source: existingLabel, label: existing.deceased ? "Yes" : "No" },
                { value: String(incoming.deceased), source: "Imported", label: incoming.deceased ? "Yes" : "No" },
              ]}
              value={String(choices.deceased ?? existing.deceased)}
              disabled={Boolean(locked)}
              onChange={(v) => setChoices({ ...choices, deceased: v === "true" })}
            />
          ) : null}
          {addresses.length ? (
            <fieldset className="flex min-w-0 flex-col gap-2">
              <legend className="mb-1.5 text-sm font-medium">Addresses</legend>
              {existing.addresses.map((a) => (
                <p key={addressKey(a)} className="text-sm text-muted-foreground">
                  Kept: {addressText(a)}
                </p>
              ))}
              {addresses.map((a, i) => (
                <div key={i} className="flex flex-col gap-2 rounded-lg border p-2.5">
                  {locked ? (
                    <p className="text-sm">Imported: {addressText(a.address)}</p>
                  ) : (
                    <Check label={`Add ${addressText(a.address)}`} checked={a.on} onCheck={(on) => setAddress(i, { on })} />
                  )}
                  {!locked && a.on && a.editing ? (
                    <>
                      {missingAddressFields(a.address).length ? <p className="text-sm text-muted-foreground">Missing {missingAddressFields(a.address).join(", ")}.</p> : null}
                      <AddressFields value={a.address} onChange={(address) => setAddress(i, { address })} />
                    </>
                  ) : null}
                </div>
              ))}
            </fieldset>
          ) : null}
          {same.length ? (
            <div className="flex flex-col gap-2 border-t pt-3">
              <p className="text-sm font-medium">Unchanged</p>
              <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
                {same.map((f) => (
                  <div key={f} className="contents">
                    <dt className="text-muted-foreground">{MERGE_LABELS[f]}</dt>
                    <dd className="mb-1 break-words whitespace-pre-wrap sm:mb-0">{existing[f]}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}
        </ModalContent>
      }
      footer={
        <ModalFooter message={!locked && problem ? <ErrorText>{problem}</ErrorText> : undefined}>
          {!locked ? (
            <Badge variant="secondary" className="mr-auto">
              {count} {count === 1 ? "change" : "changes"}
            </Badge>
          ) : null}
          <Button type="button" variant="secondary" onClick={onClose}>
            {locked ? "Close" : "Cancel"}
          </Button>
          {locked ? null : (
            <Button type="button" disabled={Boolean(problem)} onClick={() => onConfirm(target.id, checked as MergeChanges, { choices, addresses })}>
              Use this merge
            </Button>
          )}
        </ModalFooter>
      }
    />
  );
}
