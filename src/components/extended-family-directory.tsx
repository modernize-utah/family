"use client";

import { FormEvent, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { AddressesPanel } from "@/components/addresses-panel";
import { ContactCardLink, TransferActions } from "@/components/contacts/transfer-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { GenderSelect } from "@/components/gender-select";
import { SuffixMaidenNameFields } from "@/components/suffix-maiden-name-fields";
import {
  useDeleteExtendedFamilyContact,
  useExtendedFamilyContacts,
  useInviteExtendedFamilyContact,
  useSaveExtendedFamilyContact,
} from "@/hooks/use-extended-family";
import { useFamilyMembers } from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";
import {
  CONTACT_RELATIONSHIPS,
  DIRECTORY_EMERGENCY_PRIORITIES,
  DIRECTORY_EMERGENCY_PRIORITY_LABELS,
  EMERGENCY_PRIORITY_LABELS,
  type DirectoryEmergencyPriority,
} from "@/lib/emergency-contacts";
import { householdName, memberDropdownLabel } from "@/lib/person-name";
import { CONNECTION_RELATIONSHIPS, canManageFamilyMembers } from "@/server/family/constants";
import type { ExtendedFamilyContact, ExtendedFamilyContactInput } from "@/server/extended-family/types";
import type { FamilyMember } from "@/server/family/types";

type RelationshipDraft = { memberPersonId: string; relationship: string; relatedThrough: string };
type ContactDraft = Omit<ExtendedFamilyContactInput, "relationships"> & { relationships: RelationshipDraft[] };

function emptyDraft(): ContactDraft {
  return {
    personId: "",
    givenName: "",
    middleName: "",
    familyName: "",
    suffix: "",
    maidenName: "",
    preferredName: "",
    email: "",
    altEmail: "",
    phone: "",
    birthDate: "",
    sex: "",
    relationship: "other",
    emergencyPriority: "none",
    notes: "",
    relationships: [],
  };
}

function directoryName(contact: ExtendedFamilyContact) {
  if (contact.member) {
    return householdName(contact.person);
  }
  return contact.person.displayName || householdName(contact.person, "Extended family");
}

function draftFrom(contact: ExtendedFamilyContact): ContactDraft {
  return {
    personId: contact.personId,
    givenName: contact.person.givenName,
    middleName: contact.person.middleName,
    familyName: contact.person.familyName,
    suffix: contact.person.suffix ?? "",
    maidenName: contact.person.maidenName ?? "",
    preferredName: contact.person.preferredName ?? "",
    email: contact.person.email ?? "",
    altEmail: contact.person.altEmail,
    phone: contact.person.phone,
    birthDate: contact.person.birthDate ?? "",
    sex: contact.person.sex ?? "",
    relationship: contact.relationship,
    emergencyPriority: contact.emergencyPriority,
    notes: contact.notes,
    relationships: contact.relationships.map((relationship) => ({
      memberPersonId: relationship.memberPersonId,
      relationship: relationship.relationship,
      relatedThrough: relationship.relatedThrough ?? "",
    })),
  };
}

function contactSummary(contact: ExtendedFamilyContact) {
  return [contact.relationship.replaceAll("_", " "), contact.relationships[0]?.label].filter(Boolean).join(" · ");
}

function ContactCard({
  contact,
  canEdit,
  familyId,
  onEdit,
}: {
  contact: ExtendedFamilyContact;
  canEdit: boolean;
  familyId: string;
  onEdit: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const invite = useInviteExtendedFamilyContact(familyId);
  const remove = useDeleteExtendedFamilyContact(familyId);
  const name = directoryName(contact);
  const detailsId = `directory-details-${contact.id}`;
  const canInvite = !contact.deceased && !contact.member && !contact.connected && Boolean(contact.person.email || contact.otherFamilyId);
  return (
    <Card size="sm" className={expanded ? "sm:col-span-2 xl:col-span-3" : undefined}>
      <CardHeader className="flex flex-row items-start gap-1">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-start gap-2 text-left"
          aria-expanded={expanded}
          aria-controls={detailsId}
          aria-label={expanded ? `Hide details for ${name}` : `Show details for ${name}`}
          onClick={() => setExpanded((current) => !current)}
        >
          <div className="min-w-0 flex-1">
            <CardTitle className="flex flex-wrap items-center gap-1.5">
              <span className="truncate">{name}</span>
              {contact.emergencyPriority !== "none" ? (
                <Badge variant="secondary">{EMERGENCY_PRIORITY_LABELS[contact.emergencyPriority]}</Badge>
              ) : null}
              {contact.deceased ? <Badge variant="outline">Deceased</Badge> : null}
            </CardTitle>
            <CardDescription className="truncate">{contactSummary(contact)}</CardDescription>
          </div>
          <ChevronDown
            aria-hidden
            className={`mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`}
          />
        </button>
      </CardHeader>
      {expanded ? (
        <CardContent id={detailsId} className="flex flex-col gap-2">
          {contact.emergencyPriority !== "none" ||
          contact.member ||
          contact.connected ||
          contact.pendingInvite ||
          (!contact.member && !contact.connected && !contact.deceased) ? (
            <div className="flex flex-wrap gap-1.5">
              {contact.emergencyPriority !== "none" ? (
                <Badge variant="secondary">{EMERGENCY_PRIORITY_LABELS[contact.emergencyPriority]} emergency contact</Badge>
              ) : null}
              {contact.member ? <Badge variant="secondary">Household member</Badge> : null}
              {contact.connected ? <Badge variant="secondary">Connected</Badge> : null}
              {!contact.member && !contact.connected && !contact.deceased ? <Badge variant="outline">Not connected</Badge> : null}
              {contact.pendingInvite ? <Badge variant="secondary">Invite pending</Badge> : null}
            </div>
          ) : null}
          <p className="text-sm">
            {[contact.person.phone, contact.person.email, contact.person.altEmail].filter(Boolean).join(" · ") ||
              "No phone or email yet"}
          </p>
          {contact.person.maidenName ? <p className="text-sm text-muted-foreground">Maiden name: {contact.person.maidenName}</p> : null}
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
              <Button type="button" variant="secondary" size="sm" onClick={onEdit}>
                Edit
              </Button>
              <ContactCardLink familyId={familyId} personId={contact.personId} size="sm" />
              {canInvite ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={invite.isPending || (!contact.person.email && !contact.otherFamilyId)}
                  onClick={() => invite.mutate(contact.id)}
                >
                  {contact.pendingInvite ? "Resend invite" : "Invite to connect"}
                </Button>
              ) : null}
              <Button type="button" variant="destructive" size="sm" disabled={remove.isPending} onClick={() => remove.mutate(contact.id)}>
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
              title="Addresses"
            />
          ) : contact.addresses.length > 0 ? (
            <AddressesPanel familyId={familyId} personId={contact.personId} canEdit={false} title="Addresses" />
          ) : null}
        </CardContent>
      ) : null}
    </Card>
  );
}

function ContactForm({
  familyId,
  members,
  contacts,
  contact,
  onDone,
}: {
  familyId: string;
  members: FamilyMember[];
  contacts: ExtendedFamilyContact[];
  contact?: ExtendedFamilyContact;
  onDone: () => void;
}) {
  const save = useSaveExtendedFamilyContact(familyId);
  const [draft, setDraft] = useState<ContactDraft>(contact ? draftFrom(contact) : emptyDraft());
  const [error, setError] = useState("");
  const usingExisting = Boolean(draft.personId) && !contact;
  const usedSlots = useMemo(() => {
    const used = new Set(
      contacts
        .filter((entry) => entry.id !== contact?.id)
        .map((entry) => entry.emergencyPriority),
    );
    return used;
  }, [contact?.id, contacts]);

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
      setError(caught instanceof Error ? caught.message : "This person could not be saved");
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{contact ? "Edit extended family person" : "Add extended family person"}</CardTitle>
        <CardDescription>
          Store as much detail as you want, including addresses. You can mark one person as the primary emergency
          contact, one as secondary, and as many alternates as needed.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" onSubmit={onSubmit}>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="directoryRelationship">Household relationship</Label>
              <select
                id="directoryRelationship"
                className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                value={draft.relationship ?? "other"}
                onChange={(event) => setDraft((current) => ({ ...current, relationship: event.target.value }))}
              >
                {CONNECTION_RELATIONSHIPS.map((value) => (
                  <option key={value} value={value}>
                    {value.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="directoryEmergency">Emergency contact</Label>
              <select
                id="directoryEmergency"
                className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                value={draft.emergencyPriority ?? "none"}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    emergencyPriority: event.target.value as DirectoryEmergencyPriority,
                  }))
                }
              >
                {DIRECTORY_EMERGENCY_PRIORITIES.filter((priority) => {
                  if (priority === "primary" || priority === "secondary") {
                    return !usedSlots.has(priority) || draft.emergencyPriority === priority;
                  }
                  return true;
                }).map((priority) => (
                  <option key={priority} value={priority}>
                    {DIRECTORY_EMERGENCY_PRIORITY_LABELS[priority]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {!contact ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="directoryPerson">Existing household member</Label>
              <select
                id="directoryPerson"
                className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                value={draft.personId ?? ""}
                onChange={(event) => setDraft((current) => ({ ...current, personId: event.target.value }))}
              >
                <option value="">Create a new person</option>
                {members.map((member) => (
                  <option key={member.personId} value={member.personId}>
                    {memberDropdownLabel(member.person)}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {!usingExisting && (!contact || !contact.person.userId) ? (
            <>
              <div className="grid gap-3 md:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="directoryGivenName">Given name</Label>
                  <Input
                    id="directoryGivenName"
                    value={draft.givenName ?? ""}
                    onChange={(event) => setDraft((current) => ({ ...current, givenName: event.target.value }))}
                    required={!usingExisting}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="directoryMiddleName">Middle name</Label>
                  <Input
                    id="directoryMiddleName"
                    value={draft.middleName ?? ""}
                    onChange={(event) => setDraft((current) => ({ ...current, middleName: event.target.value }))}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="directoryFamilyName">Family name</Label>
                  <Input
                    id="directoryFamilyName"
                    value={draft.familyName ?? ""}
                    onChange={(event) => setDraft((current) => ({ ...current, familyName: event.target.value }))}
                  />
                </div>
              </div>
              <SuffixMaidenNameFields
                idPrefix="directory"
                suffix={draft.suffix ?? ""}
                maidenName={draft.maidenName ?? ""}
                onSuffixChange={(suffix) => setDraft((current) => ({ ...current, suffix }))}
                onMaidenNameChange={(maidenName) => setDraft((current) => ({ ...current, maidenName }))}
              />
              <div className="grid gap-3 md:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="directoryPreferredName">Preferred name</Label>
                  <Input
                    id="directoryPreferredName"
                    value={draft.preferredName ?? ""}
                    onChange={(event) => setDraft((current) => ({ ...current, preferredName: event.target.value }))}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="directoryPhone">Phone</Label>
                  <Input
                    id="directoryPhone"
                    value={draft.phone ?? ""}
                    onChange={(event) => setDraft((current) => ({ ...current, phone: event.target.value }))}
                  />
                </div>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="directoryEmail">Email</Label>
                  <Input
                    id="directoryEmail"
                    type="email"
                    value={draft.email ?? ""}
                    onChange={(event) => setDraft((current) => ({ ...current, email: event.target.value }))}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="directoryAltEmail">Alternate email</Label>
                  <Input
                    id="directoryAltEmail"
                    type="email"
                    value={draft.altEmail ?? ""}
                    onChange={(event) => setDraft((current) => ({ ...current, altEmail: event.target.value }))}
                  />
                </div>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="directoryBirthDate">Birth date</Label>
                  <Input
                    id="directoryBirthDate"
                    type="date"
                    value={draft.birthDate ?? ""}
                    onChange={(event) => setDraft((current) => ({ ...current, birthDate: event.target.value }))}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="directorySex">Gender</Label>
                  <GenderSelect
                    id="directorySex"
                    value={draft.sex ?? ""}
                    onChange={(value) => setDraft((current) => ({ ...current, sex: value }))}
                  />
                </div>
              </div>
            </>
          ) : null}
          <div className="flex flex-col gap-2">
            <Label>Relationships</Label>
            <p className="text-sm text-muted-foreground">
              Record who this person is related to, such as a niece related to Jason through his sister.
            </p>
            {draft.relationships.length > 0 ? (
              <div className="hidden gap-2 text-sm text-muted-foreground md:grid md:grid-cols-[1fr_1fr_1fr_auto]">
                <span>Related to</span>
                <span>Relationship</span>
                <span>Related through</span>
                <span className="w-16" />
              </div>
            ) : null}
            {draft.relationships.map((entry, index) => (
              <div key={`${entry.memberPersonId}-${index}`} className="grid gap-2 md:grid-cols-[1fr_1fr_1fr_auto]">
                <select
                  aria-label="Related to"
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
                  <option value="">Related to</option>
                  {members.map((member) => (
                    <option key={member.personId} value={member.personId}>
                      {memberDropdownLabel(member.person)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Relationship"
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
                <select
                  aria-label="Related through"
                  className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                  value={entry.relatedThrough}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      relationships: current.relationships.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, relatedThrough: event.target.value } : item,
                      ),
                    }))
                  }
                >
                  <option value="">Related through</option>
                  {CONTACT_RELATIONSHIPS.map((relationship) => (
                    <option key={relationship} value={relationship}>
                      {relationship}
                    </option>
                  ))}
                  {entry.relatedThrough &&
                  !(CONTACT_RELATIONSHIPS as readonly string[]).includes(entry.relatedThrough) ? (
                    <option value={entry.relatedThrough}>{entry.relatedThrough}</option>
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
                  relationships: [...current.relationships, { memberPersonId: "", relationship: "", relatedThrough: "" }],
                }))
              }
            >
              Add relationship
            </Button>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="directoryNotes">Notes</Label>
            <Textarea
              id="directoryNotes"
              value={draft.notes ?? ""}
              onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))}
            />
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={save.isPending}>
              Save person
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

export function ExtendedFamilyDirectory({ familyId }: { familyId: string }) {
  const members = useFamilyMembers(familyId);
  const me = useMe();
  const contacts = useExtendedFamilyContacts(familyId);
  const self = members.data?.find((member) => member.personId === me.data?.person.id);
  const canEdit = Boolean(self && canManageFamilyMembers(self));
  const [editing, setEditing] = useState<ExtendedFamilyContact | "new" | null>(null);

  if (members.isLoading || me.isLoading || contacts.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading extended family people…</p>;
  }
  if (contacts.isError || !contacts.data) {
    return <p className="text-sm text-destructive">Extended family people could not be loaded.</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>People</CardTitle>
          <CardDescription>
            {canEdit
              ? "Add as many people as needed, with any details and addresses you want. Mark a primary emergency contact, a secondary emergency contact, and as many alternates as needed. Invite someone to connect their household."
              : "People this family keeps in the extended family directory."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {canEdit && editing !== "new" ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => setEditing("new")}>
                Add person
              </Button>
              <TransferActions familyId={familyId} section="extensions" />
            </div>
          ) : null}
        </CardContent>
      </Card>
      {editing === "new" ? (
        <ContactForm familyId={familyId} members={members.data ?? []} contacts={contacts.data} onDone={() => setEditing(null)} />
      ) : null}
      {editing && editing !== "new" ? (
        <ContactForm
          familyId={familyId}
          members={members.data ?? []}
          contacts={contacts.data}
          contact={editing}
          onDone={() => setEditing(null)}
        />
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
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
    </div>
  );
}
