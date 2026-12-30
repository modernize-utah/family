"use client";

import { FormEvent, useMemo, useState } from "react";
import { AddressesPanel } from "@/components/addresses-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { GenderSelect } from "@/components/gender-select";
import { useDefaultFamily, useFamilyMembers } from "@/hooks/use-families";
import {
  useDeleteEmergencyContact,
  useEmergencyContacts,
  useInviteEmergencyContact,
  useSaveEmergencyContact,
} from "@/hooks/use-contacts";
import { useMe } from "@/hooks/use-me";
import {
  CONTACT_RELATIONSHIPS,
  EMERGENCY_PRIORITIES,
  EMERGENCY_PRIORITY_LABELS,
  type EmergencyPriority,
} from "@/lib/emergency-contacts";
import { householdName } from "@/lib/person-name";
import { isChildMember } from "@/server/family/constants";
import type { EmergencyContact, EmergencyContactInput } from "@/server/contacts/types";
import type { FamilyMember } from "@/server/family/types";

type RelationshipDraft = { memberPersonId: string; relationship: string };

function emptyDraft(priority: EmergencyPriority): EmergencyContactInput & { relationships: RelationshipDraft[] } {
  return {
    priority,
    personId: "",
    givenName: "",
    middleName: "",
    familyName: "",
    preferredName: "",
    email: "",
    altEmail: "",
    phone: "",
    birthDate: "",
    sex: "",
    notes: "",
    relationships: [],
  };
}

function draftFrom(contact: EmergencyContact) {
  return {
    priority: contact.priority,
    personId: contact.personId,
    givenName: contact.person.givenName,
    middleName: contact.person.middleName,
    familyName: contact.person.familyName,
    preferredName: contact.person.preferredName ?? "",
    email: contact.person.email ?? "",
    altEmail: contact.person.altEmail,
    phone: contact.person.phone,
    birthDate: contact.person.birthDate ?? "",
    sex: contact.person.sex ?? "",
    notes: contact.notes,
    relationships: contact.relationships.map((relationship) => ({
      memberPersonId: relationship.memberPersonId,
      relationship: relationship.relationship,
    })),
  };
}

function ContactCard({
  contact,
  canEdit,
  familyId,
  onEdit,
}: {
  contact: EmergencyContact;
  canEdit: boolean;
  familyId: string;
  onEdit: () => void;
}) {
  const invite = useInviteEmergencyContact(familyId);
  const remove = useDeleteEmergencyContact(familyId);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {EMERGENCY_PRIORITY_LABELS[contact.priority]} emergency contact
          {contact.member ? <Badge variant="secondary">Member</Badge> : <Badge variant="outline">Not a member</Badge>}
          {contact.pendingInvite ? <Badge variant="secondary">Invite pending</Badge> : null}
        </CardTitle>
        <CardDescription>{householdName(contact.person, contact.person.displayName || "Emergency contact")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm">
          {[contact.person.phone, contact.person.email, contact.person.altEmail].filter(Boolean).join(" · ") ||
            "No phone or email yet"}
        </p>
        {contact.relationships.length > 0 ? (
          <ul className="text-sm text-muted-foreground">
            {contact.relationships.map((relationship) => (
              <li key={relationship.id}>{relationship.label}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No family relationships added yet.</p>
        )}
        {contact.notes ? <p className="text-sm">{contact.notes}</p> : null}
        {contact.addresses.length > 0 ? (
          <ul className="text-sm text-muted-foreground">
            {contact.addresses.map((address) => (
              <li key={address.id}>
                {address.label}
                {address.isPrimary ? " · Primary" : ""}: {address.line1}, {address.city}
              </li>
            ))}
          </ul>
        ) : null}
        {canEdit ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={onEdit}>
              Edit
            </Button>
            {!contact.member || (!contact.person.userId && contact.person.email) ? (
              <Button
                type="button"
                variant="outline"
                disabled={invite.isPending || !contact.person.email}
                onClick={() => invite.mutate(contact.id)}
              >
                {contact.pendingInvite ? "Resend invite" : "Invite as member"}
              </Button>
            ) : null}
            <Button type="button" variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate(contact.id)}>
              Remove
            </Button>
          </div>
        ) : null}
        {invite.isError ? <p className="text-sm text-destructive">{invite.error.message}</p> : null}
        {remove.isError ? <p className="text-sm text-destructive">{remove.error.message}</p> : null}
        {canEdit ? (
          <AddressesPanel
            familyId={familyId}
            personId={contact.personId}
            canEdit={!contact.person.userId}
            title="Contact addresses"
          />
        ) : contact.addresses.length > 0 ? (
          <AddressesPanel familyId={familyId} personId={contact.personId} canEdit={false} title="Contact addresses" />
        ) : null}
      </CardContent>
    </Card>
  );
}

function ContactForm({
  familyId,
  members,
  contact,
  defaultPriority,
  onDone,
}: {
  familyId: string;
  members: FamilyMember[];
  contact?: EmergencyContact;
  defaultPriority: EmergencyPriority;
  onDone: () => void;
}) {
  const save = useSaveEmergencyContact(familyId);
  const [draft, setDraft] = useState(contact ? draftFrom(contact) : emptyDraft(defaultPriority));
  const [error, setError] = useState("");
  const usingExisting = Boolean(draft.personId) && !contact;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await save.mutateAsync({
        id: contact?.id ?? null,
        draft: {
          ...draft,
          personId: contact ? undefined : draft.personId || undefined,
          birthDate: draft.birthDate || null,
          sex: draft.sex || null,
          email: draft.email || null,
          relationships: draft.relationships.filter((entry) => entry.memberPersonId && entry.relationship),
        },
      });
      onDone();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The contact could not be saved");
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{contact ? "Edit emergency contact" : "Add emergency contact"}</CardTitle>
        <CardDescription>
          Contacts can be family members or people who are not members yet. Add how they relate to each member, such as
          Mom&apos;s Dad.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" onSubmit={onSubmit}>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="contactPriority">Priority</Label>
              <select
                id="contactPriority"
                className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                value={draft.priority}
                onChange={(event) => setDraft((current) => ({ ...current, priority: event.target.value }))}
              >
                {EMERGENCY_PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {EMERGENCY_PRIORITY_LABELS[priority]}
                  </option>
                ))}
              </select>
            </div>
            {!contact ? (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="contactPerson">Existing member</Label>
                <select
                  id="contactPerson"
                  className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                  value={draft.personId ?? ""}
                  onChange={(event) => setDraft((current) => ({ ...current, personId: event.target.value }))}
                >
                  <option value="">Create a new person</option>
                  {members.map((member) => (
                    <option key={member.personId} value={member.personId}>
                      {householdName(member.person)}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>
          {!usingExisting && (!contact || !contact.person.userId) ? (
            <>
              <div className="grid gap-3 md:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="contactGivenName">Given name</Label>
                  <Input
                    id="contactGivenName"
                    value={draft.givenName ?? ""}
                    onChange={(event) => setDraft((current) => ({ ...current, givenName: event.target.value }))}
                    required={!usingExisting}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="contactMiddleName">Middle name</Label>
                  <Input
                    id="contactMiddleName"
                    value={draft.middleName ?? ""}
                    onChange={(event) => setDraft((current) => ({ ...current, middleName: event.target.value }))}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="contactFamilyName">Family name</Label>
                  <Input
                    id="contactFamilyName"
                    value={draft.familyName ?? ""}
                    onChange={(event) => setDraft((current) => ({ ...current, familyName: event.target.value }))}
                  />
                </div>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="contactPreferredName">Preferred name</Label>
                  <Input
                    id="contactPreferredName"
                    value={draft.preferredName ?? ""}
                    onChange={(event) => setDraft((current) => ({ ...current, preferredName: event.target.value }))}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="contactPhone">Phone</Label>
                  <Input
                    id="contactPhone"
                    value={draft.phone ?? ""}
                    onChange={(event) => setDraft((current) => ({ ...current, phone: event.target.value }))}
                  />
                </div>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="contactEmail">Email</Label>
                  <Input
                    id="contactEmail"
                    type="email"
                    value={draft.email ?? ""}
                    onChange={(event) => setDraft((current) => ({ ...current, email: event.target.value }))}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="contactAltEmail">Alternate email</Label>
                  <Input
                    id="contactAltEmail"
                    type="email"
                    value={draft.altEmail ?? ""}
                    onChange={(event) => setDraft((current) => ({ ...current, altEmail: event.target.value }))}
                  />
                </div>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="contactBirthDate">Birth date</Label>
                  <Input
                    id="contactBirthDate"
                    type="date"
                    value={draft.birthDate ?? ""}
                    onChange={(event) => setDraft((current) => ({ ...current, birthDate: event.target.value }))}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="contactSex">Gender</Label>
                  <GenderSelect
                    id="contactSex"
                    value={draft.sex ?? ""}
                    onChange={(value) => setDraft((current) => ({ ...current, sex: value }))}
                  />
                </div>
              </div>
            </>
          ) : null}
          <div className="flex flex-col gap-2">
            <Label>Relationships</Label>
            {draft.relationships.map((entry, index) => (
              <div key={`${entry.memberPersonId}-${index}`} className="grid gap-2 md:grid-cols-[1fr_1fr_auto]">
                <select
                  className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                  value={entry.memberPersonId}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      relationships: current.relationships.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, memberPersonId: event.target.value } : item,
                      ),
                    }))
                  }
                >
                  <option value="">Family member</option>
                  {members.map((member) => (
                    <option key={member.personId} value={member.personId}>
                      {householdName(member.person)}
                    </option>
                  ))}
                </select>
                <select
                  className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                  value={entry.relationship}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      relationships: current.relationships.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, relationship: event.target.value } : item,
                      ),
                    }))
                  }
                >
                  <option value="">Relationship</option>
                  {CONTACT_RELATIONSHIPS.map((relationship) => (
                    <option key={relationship} value={relationship}>
                      {relationship}
                    </option>
                  ))}
                  {entry.relationship &&
                  !(CONTACT_RELATIONSHIPS as readonly string[]).includes(entry.relationship) ? (
                    <option value={entry.relationship}>{entry.relationship}</option>
                  ) : null}
                </select>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() =>
                    setDraft((current) => ({
                      ...current,
                      relationships: current.relationships.filter((_, itemIndex) => itemIndex !== index),
                    }))
                  }
                >
                  Remove
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                setDraft((current) => ({
                  ...current,
                  relationships: [...current.relationships, { memberPersonId: "", relationship: "" }],
                }))
              }
            >
              Add relationship
            </Button>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="contactNotes">Notes</Label>
            <Textarea
              id="contactNotes"
              value={draft.notes ?? ""}
              onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))}
            />
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={save.isPending}>
              Save contact
            </Button>
            <Button type="button" variant="ghost" onClick={onDone}>
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function EmergencyContactsPanel() {
  const family = useDefaultFamily();
  const members = useFamilyMembers(family.data?.id ?? "");
  const me = useMe();
  const contacts = useEmergencyContacts(family.data?.id ?? "");
  const self = members.data?.find((member) => member.personId === me.data?.person.id);
  const canEdit = Boolean(self && self.accessRole === "owner" && !isChildMember(self));
  const [editing, setEditing] = useState<EmergencyContact | "new" | null>(null);

  const used = useMemo(() => new Set((contacts.data ?? []).map((contact) => contact.priority)), [contacts.data]);
  const nextPriority: EmergencyPriority = !used.has("primary")
    ? "primary"
    : !used.has("secondary")
      ? "secondary"
      : "alternate";
  const familyId = family.data?.id ?? "";

  if (family.isLoading || members.isLoading || me.isLoading || contacts.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading emergency contacts…</p>;
  }
  if (family.isError || !family.data) {
    return <p className="text-sm text-destructive">Family could not be loaded.</p>;
  }
  if (contacts.isError || !contacts.data) {
    return <p className="text-sm text-destructive">Emergency contacts could not be loaded.</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Emergency contacts</CardTitle>
          <CardDescription>
            {canEdit
              ? "Owners can add a primary contact, a secondary contact, and as many alternate contacts as needed, including people who are not members yet."
              : "Emergency contacts for this family."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {canEdit && editing !== "new" ? (
            <Button type="button" onClick={() => setEditing("new")}>
              Add {EMERGENCY_PRIORITY_LABELS[nextPriority].toLowerCase()} contact
            </Button>
          ) : null}
        </CardContent>
      </Card>
      {editing === "new" ? (
        <ContactForm
          familyId={familyId}
          members={members.data ?? []}
          defaultPriority={nextPriority}
          onDone={() => setEditing(null)}
        />
      ) : null}
      {editing && editing !== "new" ? (
        <ContactForm
          familyId={familyId}
          members={members.data ?? []}
          contact={editing}
          defaultPriority={editing.priority}
          onDone={() => setEditing(null)}
        />
      ) : null}
      {contacts.data.map((contact) =>
        editing && editing !== "new" && editing.id === contact.id ? null : (
          <ContactCard
            key={contact.id}
            contact={contact}
            canEdit={canEdit}
            familyId={familyId}
            onEdit={() => setEditing(contact)}
          />
        ),
      )}
    </div>
  );
}
