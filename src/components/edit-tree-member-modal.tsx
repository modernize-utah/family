"use client";

import { useState } from "react";
import { BirthDateFields } from "@/components/birth-date-fields";
import { Field, SelectField } from "@/components/contacts/fields";
import { GenderSelect } from "@/components/gender-select";
import { Button } from "@/components/ui/button";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { useSaveExtendedFamilyContact } from "@/hooks/use-extended-family";
import { useUpdateMember } from "@/hooks/use-families";
import type { PedigreePerson } from "@/lib/pedigree/types";
import type { ExtendedFamilyContact } from "@/server/extended-family/types";
import type { FamilyMember } from "@/server/family/types";
import type { Person } from "@/server/profile/types";

export type SavedTreeMember = Pick<PedigreePerson, "personId" | "givenName" | "familyName" | "displayName" | "birthDate" | "sex" | "living">;

export function EditTreeMemberModal({
  familyId,
  person,
  member,
  contact,
  open,
  onOpenChange,
  onSaved,
}: {
  familyId: string;
  person: Person;
  member: FamilyMember | null;
  contact: ExtendedFamilyContact | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (person: SavedTreeMember) => void;
}) {
  const updateMember = useUpdateMember(familyId);
  const saveContact = useSaveExtendedFamilyContact(familyId);
  const [givenName, setGivenName] = useState(person.givenName);
  const [middleName, setMiddleName] = useState(person.middleName);
  const [familyName, setFamilyName] = useState(person.familyName);
  const [suffix, setSuffix] = useState(person.suffix ?? "");
  const [maidenName, setMaidenName] = useState(person.maidenName ?? "");
  const [preferredName, setPreferredName] = useState(person.preferredName ?? "");
  const [familyTitle, setFamilyTitle] = useState(person.familyTitle ?? "");
  const [slug, setSlug] = useState(person.slug);
  const [phone, setPhone] = useState(person.phone);
  const [email, setEmail] = useState(person.email ?? "");
  const [altEmail, setAltEmail] = useState(person.altEmail);
  const [birthDate, setBirthDate] = useState(person.birthDate ?? "");
  const [sex, setSex] = useState(person.sex ?? "");
  const [living, setLiving] = useState(person.living && !contact?.deceased);
  const [error, setError] = useState<string | null>(null);
  const household = Boolean(member);
  const saving = updateMember.isPending || saveContact.isPending;

  async function submit() {
    setError(null);
    try {
      if (!member && !contact) {
        throw new Error("This person's details are still loading");
      }
      const nextBirthDate = birthDate || null;
      const nextSex = sex || null;
      if (member) {
        await updateMember.mutateAsync({
          personId: member.personId,
          givenName,
          middleName,
          familyName,
          suffix,
          maidenName,
          preferredName,
          familyTitle,
          slug,
          phone,
          altEmail,
          birthDate: nextBirthDate,
          sex: nextSex,
        });
      } else if (contact) {
        await saveContact.mutateAsync({
          id: contact.id,
          draft: {
            givenName,
            middleName,
            familyName,
            suffix,
            maidenName,
            preferredName,
            email: email || null,
            altEmail: altEmail || null,
            phone: phone || null,
            birthDate: nextBirthDate,
            sex: nextSex,
            deceased: !living,
          },
        });
      }
      onSaved?.({
        personId: person.id,
        givenName,
        familyName,
        displayName: preferredName.trim() || [givenName, familyName].filter(Boolean).join(" "),
        birthDate: nextBirthDate,
        sex: nextSex,
        living,
      });
      onOpenChange(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "This person could not be saved");
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size="large"
      header={<ModalHeader title={`Edit ${person.displayName || person.givenName}`} description="Update this person's details." />}
      content={
        <ModalContent>
          <div className="grid gap-3 md:grid-cols-3">
            <Field label="Given name" value={givenName} onValue={setGivenName} required />
            <Field label="Middle name" value={middleName} onValue={setMiddleName} />
            <Field label="Family name" value={familyName} onValue={setFamilyName} />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Suffix" value={suffix} onValue={setSuffix} placeholder="Jr., III" />
            <Field label="Maiden name" value={maidenName} onValue={setMaidenName} />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Preferred name" value={preferredName} onValue={setPreferredName} />
            {household ? <Field label="Family title" value={familyTitle} onValue={setFamilyTitle} placeholder="Dad, Mom" /> : null}
          </div>
          {household ? <Field label="Slug" value={slug} onValue={setSlug} /> : null}
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Phone" value={phone} onValue={setPhone} />
            {household ? (
              <Field label="Alternate email" type="email" value={altEmail} onValue={setAltEmail} />
            ) : (
              <Field label="Email" type="email" value={email} onValue={setEmail} />
            )}
          </div>
          {household ? null : <Field label="Alternate email" type="email" value={altEmail} onValue={setAltEmail} />}
          <BirthDateFields idPrefix="treeEdit" value={birthDate} onChange={setBirthDate} />
          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="treeEditSex" className="text-sm font-medium">
              Gender
            </label>
            <GenderSelect id="treeEditSex" value={sex} onChange={setSex} />
          </div>
          {household ? null : (
            <SelectField label="Living" value={living ? "yes" : "no"} onChange={(event) => setLiving(event.target.value === "yes")}>
              <option value="yes">Living</option>
              <option value="no">Deceased</option>
            </SelectField>
          )}
        </ModalContent>
      }
      footer={
        <ModalFooter message={error ? <p className="text-sm text-destructive">{error}</p> : null}>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void submit()} disabled={saving || !givenName.trim()}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </ModalFooter>
      }
    />
  );
}
