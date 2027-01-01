"use client";

import Link from "next/link";
import { useState } from "react";
import { Download, Upload } from "lucide-react";
import { Check, ErrorText, errorText, Field, SelectField } from "@/components/contacts/fields";
import { Button } from "@/components/ui/button";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { exportHref } from "@/hooks/use-contact-transfer";
import { useExtendedFamilyContacts } from "@/hooks/use-extended-family";
import { useFamilyMembers } from "@/hooks/use-families";
import { EXPORT_FILES, EXPORT_FORMATS, type ExportFormat } from "@/lib/contacts/types";
import { memberDropdownLabel } from "@/lib/person-name";

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function ContactCardLink({
  familyId,
  personId,
  size,
}: {
  familyId: string;
  personId: string;
  size?: "default" | "sm";
}) {
  return (
    <Button asChild variant="outline" size={size}>
      <a href={exportHref(familyId, { people: [personId] })} download>
        <Download aria-hidden />
        Download contact card
      </a>
    </Button>
  );
}

function ExportDialog({ familyId, initialScope, onClose }: { familyId: string; initialScope: string; onClose: () => void }) {
  const members = useFamilyMembers(familyId);
  const directory = useExtendedFamilyContacts(familyId);
  const [format, setFormat] = useState<ExportFormat>("vcard");
  const [scope, setScope] = useState(initialScope);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [notes, setNotes] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const people = new Map<string, { name: string; household: boolean; listed: boolean }>();
  for (const m of members.data ?? []) people.set(m.personId, { name: memberDropdownLabel(m.person), household: true, listed: false });
  for (const c of directory.data ?? []) {
    const known = people.get(c.personId);
    people.set(c.personId, { name: known?.name ?? (c.person.displayName || "Unnamed"), household: Boolean(known), listed: true });
  }
  const all = [...people.entries()];
  const count =
    scope === "custom" ? picked.size : all.filter(([, p]) => scope === "all" || (scope === "members" ? p.household : p.listed)).length;

  async function download() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(exportHref(familyId, { format, scope, notes, people: scope === "custom" ? [...picked] : undefined }));
      if (!response.ok) throw new Error(((await response.json().catch(() => null)) as { error?: string } | null)?.error ?? "Export failed");
      const filename = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? `contacts.${EXPORT_FILES[format].extension}`;
      saveBlob(await response.blob(), filename);
      onClose();
    } catch (caught) {
      setError(errorText(caught));
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      header={<ModalHeader title="Export contacts" description="Includes names, contact details, birthdays, and addresses you can see." />}
      content={
        <ModalContent>
          <SelectField label="Format" value={format} onChange={(e) => setFormat(e.target.value as ExportFormat)}>
            {EXPORT_FORMATS.map((f) => (
              <option key={f} value={f}>
                {EXPORT_FILES[f].label}
              </option>
            ))}
          </SelectField>
          <SelectField label="People" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="members">Household members</option>
            <option value="directory">Extended family directory</option>
            <option value="all">Everyone</option>
            <option value="custom">Choose people</option>
          </SelectField>
          {scope === "custom" ? (
            <>
              <Field label="Search" type="search" value={search} onValue={setSearch} />
              <div className="flex max-h-56 flex-col gap-2 overflow-y-auto rounded-lg border p-3">
                {all
                  .filter(([, p]) => p.name.toLowerCase().includes(search.toLowerCase()))
                  .map(([id, p]) => (
                    <Check
                      key={id}
                      label={p.name}
                      checked={picked.has(id)}
                      onCheck={(on) => {
                        const next = new Set(picked);
                        if (on) next.add(id);
                        else next.delete(id);
                        setPicked(next);
                      }}
                    />
                  ))}
              </div>
            </>
          ) : null}
          <Check label="Include directory notes" checked={notes} onCheck={setNotes} />
          <p role="status" className="text-sm text-muted-foreground">
            {count} {count === 1 ? "person" : "people"} will be exported.
          </p>
          <ErrorText>{error}</ErrorText>
        </ModalContent>
      }
      footer={
        <ModalFooter>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={!count || busy} onClick={() => void download()}>
            <Download aria-hidden />
            {busy ? "Exporting…" : "Download"}
          </Button>
        </ModalFooter>
      }
    />
  );
}

export function TransferActions({ familyId, section }: { familyId: string; section: "members" | "extensions" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button asChild variant="outline">
        <Link href={`/families/${familyId}/${section}/import`}>
          <Upload aria-hidden />
          Import
        </Link>
      </Button>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <Download aria-hidden />
        Export
      </Button>
      {open ? <ExportDialog familyId={familyId} initialScope={section === "members" ? "members" : "directory"} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
