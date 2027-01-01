"use client";

import { useMemo, useState } from "react";
import { SelectField } from "@/components/contacts/fields";
import { Button } from "@/components/ui/button";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { householdName, withSuffix } from "@/lib/person-name";
import type { AddRelativeRelation, MoveRelativeInput, PedigreePerson } from "@/lib/pedigree/types";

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

export function MoveTreeMemberModal({
  open,
  onOpenChange,
  person,
  people,
  saving,
  error,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  person: PedigreePerson;
  people: PedigreePerson[];
  saving: boolean;
  error: string | null;
  onSubmit: (input: MoveRelativeInput) => Promise<void>;
}) {
  const others = useMemo(
    () => people.filter((item) => item.personId !== person.personId).sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [people, person.personId],
  );
  const [targetPersonId, setTargetPersonId] = useState(others[0]?.personId ?? "");
  const [relation, setRelation] = useState<AddRelativeRelation>("child");

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      header={
        <ModalHeader
          title={`Move ${person.displayName}`}
          description="Change this person's relationship on the tree. Use this when a parent, spouse, child, or sibling was added by mistake."
        />
      }
      content={
        <ModalContent>
          <SelectField label="Related to" value={targetPersonId} onChange={(event) => setTargetPersonId(event.target.value)}>
            <option value="">Choose a person</option>
            {others.map((item) => (
              <option key={item.personId} value={item.personId}>
                {existingPersonLabel(item)}
              </option>
            ))}
          </SelectField>
          <SelectField label="New relationship" value={relation} onChange={(event) => setRelation(event.target.value as AddRelativeRelation)}>
            {RELATIONS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </SelectField>
          <p className="text-sm text-muted-foreground">
            {person.displayName} will be the {relation} of the selected person.
          </p>
        </ModalContent>
      }
      footer={
        <ModalFooter message={error ? <p className="text-sm text-destructive">{error}</p> : null}>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={saving || !targetPersonId}
            onClick={() => void onSubmit({ personId: person.personId, targetPersonId, relation })}
          >
            {saving ? "Saving…" : "Move"}
          </Button>
        </ModalFooter>
      }
    />
  );
}
