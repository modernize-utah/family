"use client";

import { useMemo, useState } from "react";
import { BirthDateFields } from "@/components/birth-date-fields";
import { Field, SelectField } from "@/components/contacts/fields";
import { Button } from "@/components/ui/button";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { householdName, withSuffix } from "@/lib/person-name";
import type { AddRelativeDestination, AddRelativeInput, AddRelativeRelation, PedigreePerson } from "@/lib/pedigree/types";

const RELATIONS: Array<{ id: AddRelativeRelation; label: string }> = [
  { id: "parent", label: "Parent" },
  { id: "spouse", label: "Spouse" },
  { id: "child", label: "Child" },
  { id: "sibling", label: "Sibling" },
];

function existingPersonLabel(person: PedigreePerson) {
  const name = [householdName(person, person.displayName), person.familyName].filter(Boolean).join(" ");
  return withSuffix(name, person.suffix);
}

export function AddRelativeModal({
  open,
  onOpenChange,
  target,
  people,
  initialRelation,
  initialPersonId,
  parentRole,
  saving,
  error,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: PedigreePerson | null;
  people: PedigreePerson[];
  initialRelation: AddRelativeRelation;
  initialPersonId?: string;
  parentRole?: "father" | "mother" | "parent";
  saving: boolean;
  error: string | null;
  onSubmit: (input: AddRelativeInput) => Promise<void>;
}) {
  const [relation, setRelation] = useState<AddRelativeRelation>(initialRelation);
  const [mode, setMode] = useState<"new" | "existing">(initialPersonId ? "existing" : "new");
  const [personId, setPersonId] = useState(initialPersonId ?? "");
  const [givenName, setGivenName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [familyName, setFamilyName] = useState(target?.familyName ?? "");
  const [suffix, setSuffix] = useState("");
  const [maidenName, setMaidenName] = useState("");
  const [sex, setSex] = useState(parentRole === "father" ? "Male" : parentRole === "mother" ? "Female" : "");
  const [birthDate, setBirthDate] = useState("");
  const [living, setLiving] = useState(true);
  const [destination, setDestination] = useState<AddRelativeDestination>("directory");

  const householdEligible = Boolean(target?.household && (relation === "spouse" || relation === "child" || relation === "sibling"));
  const others = useMemo(
    () => people.filter((person) => person.personId !== target?.personId).sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [people, target?.personId],
  );

  async function submit() {
    if (!target) return;
    await onSubmit({
      targetPersonId: target.personId,
      relation,
      personId: mode === "existing" ? personId : undefined,
      destination: householdEligible ? destination : "directory",
      givenName: mode === "new" ? givenName : undefined,
      middleName: mode === "new" ? middleName : undefined,
      familyName: mode === "new" ? familyName : undefined,
      suffix: mode === "new" ? suffix : undefined,
      maidenName: mode === "new" ? maidenName : undefined,
      sex: mode === "new" ? sex || null : undefined,
      birthDate: mode === "new" ? birthDate || null : undefined,
      living,
      parentRole,
    });
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      header={
        <ModalHeader
          title={target ? `Add a relative for ${target.displayName}` : "Add a relative"}
          description="Parents, spouses, children, and siblings are linked on the tree."
        />
      }
      content={
        <ModalContent>
          <SelectField label="Relationship" value={relation} onChange={(event) => setRelation(event.target.value as AddRelativeRelation)}>
            {RELATIONS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </SelectField>
          <SelectField label="Person" value={mode} onChange={(event) => setMode(event.target.value as "new" | "existing")}>
            <option value="new">Create a new person</option>
            <option value="existing">Link someone already in this family</option>
          </SelectField>
          {mode === "existing" ? (
            <SelectField label="Existing person" value={personId} onChange={(event) => setPersonId(event.target.value)}>
              <option value="">Choose a person</option>
              {others.map((person) => (
                <option key={person.personId} value={person.personId}>
                  {existingPersonLabel(person)}
                </option>
              ))}
            </SelectField>
          ) : (
            <>
              <Field label="Given name" value={givenName} onValue={setGivenName} required />
              <Field label="Middle name" value={middleName} onValue={setMiddleName} />
              <Field label="Family name" value={familyName} onValue={setFamilyName} />
              <Field label="Suffix" value={suffix} onValue={setSuffix} placeholder="Jr., III" />
              <Field label="Maiden name" value={maidenName} onValue={setMaidenName} />
              <SelectField label="Gender" value={sex} onChange={(event) => setSex(event.target.value)}>
                <option value="">Not specified</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </SelectField>
              <BirthDateFields value={birthDate} onChange={setBirthDate} />
              <SelectField label="Living" value={living ? "yes" : "no"} onChange={(event) => setLiving(event.target.value === "yes")}>
                <option value="yes">Living</option>
                <option value="no">Deceased</option>
              </SelectField>
            </>
          )}
          {householdEligible && mode === "new" ? (
            <SelectField
              label="Save as"
              value={destination}
              onChange={(event) => setDestination(event.target.value as AddRelativeDestination)}
            >
              <option value="directory">Extended family</option>
              {relation === "spouse" ? <option value="spouse">Household spouse</option> : null}
              {relation === "spouse" ? <option value="partner">Household partner</option> : null}
              {relation !== "spouse" ? <option value="child">Household child</option> : null}
            </SelectField>
          ) : (
            <p className="text-sm text-muted-foreground">This person will be saved to Extended Family and linked on the tree.</p>
          )}
        </ModalContent>
      }
      footer={
        <ModalFooter message={error ? <p className="text-sm text-destructive">{error}</p> : null}>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void submit()} disabled={saving || (mode === "existing" ? !personId : !givenName.trim())}>
            {saving ? "Saving…" : "Add"}
          </Button>
        </ModalFooter>
      }
    />
  );
}
