"use client";

import { BabyIcon, GitBranchIcon, HeartIcon, MoveIcon, PanelRightIcon, PencilIcon, Trash2Icon, UserMinusIcon, UserPlusIcon, UserRoundIcon, UsersIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { EditTreeMemberModal } from "@/components/edit-tree-member-modal";
import { PersonAvatar } from "@/components/person-avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useExtendedFamilyContacts } from "@/hooks/use-extended-family";
import { useFamilyMembers } from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";
import { usePanelCollapsed } from "@/hooks/use-panel-collapsed";
import { isLocalPersonId } from "@/lib/pedigree/graph";
import type { SavedTreeMember } from "@/components/edit-tree-member-modal";
import type { AddRelativeRelation, PedigreePerson } from "@/lib/pedigree/types";
import { formatBirthDate } from "@/lib/birth-date";
import { fullNameWithSuffix, householdName } from "@/lib/person-name";
import { canonicalGender } from "@/server/family/person-fields";
import type { Person } from "@/server/profile/types";

function detail(label: string, value: string | null | undefined) {
  if (!value) return null;
  return (
    <p className="text-sm">
      <span className="text-muted-foreground">{label}: </span>
      {value}
    </p>
  );
}

function fallbackPerson(person: PedigreePerson): Person {
  return {
    id: person.personId,
    userId: null,
    email: null,
    username: null,
    slug: person.personId,
    altEmail: "",
    givenName: person.givenName,
    middleName: person.middleName ?? "",
    familyName: person.familyName,
    suffix: person.suffix,
    maidenName: person.maidenName,
    preferredName: person.preferredName,
    familyTitle: person.familyTitle,
    displayName: person.displayName,
    birthDate: person.birthDate,
    sex: person.sex,
    phone: "",
    living: person.living,
  };
}

export function TreeMemberPanel({
  familyId,
  person,
  canEdit,
  isRoot,
  onViewTree,
  onAddRelative,
  onMove,
  onRemove,
  onDelete,
  pending,
  onSaved,
  onClose,
}: {
  familyId: string;
  person: PedigreePerson;
  canEdit: boolean;
  isRoot: boolean;
  pending?: boolean;
  onViewTree: () => void;
  onAddRelative: (relation: AddRelativeRelation) => void;
  onMove?: () => void;
  onRemove?: () => void;
  onDelete?: () => void;
  onSaved?: (person: SavedTreeMember) => void;
  onClose: () => void;
}) {
  const me = useMe();
  const members = useFamilyMembers(familyId);
  const contacts = useExtendedFamilyContacts(familyId);
  const [editing, setEditing] = useState(false);
  const [collapsed, setCollapsed] = usePanelCollapsed("Tree member");
  const member = members.data?.find((item) => item.personId === person.personId) ?? null;
  const contact = contacts.data?.find((item) => item.personId === person.personId) ?? null;
  const record = member?.person ?? contact?.person ?? fallbackPerson(person);
  const name = householdName(record, person.displayName);
  const fullName = fullNameWithSuffix(record);
  const local = isLocalPersonId(person.personId);
  const claimed = Boolean(record.userId);
  const isSelf = record.id === me.data?.person.id;
  const detailsReady = Boolean(member || contact);
  const canEditDetails = canEdit && !local && detailsReady && (isSelf || !claimed);
  const loading = !local && (members.isLoading || contacts.isLoading);

  if (collapsed) {
    return (
      <aside className="flex w-full shrink-0 items-center justify-end border-t bg-background p-2 md:w-12 md:flex-col md:border-t-0 md:border-l">
        <Button type="button" size="icon" variant="ghost" aria-label="Expand Tree member panel" onClick={() => setCollapsed(false)}>
          <PanelRightIcon />
        </Button>
      </aside>
    );
  }

  return (
    <aside className="flex max-h-[45%] w-full shrink-0 flex-col border-t bg-background md:max-h-none md:w-80 md:border-t-0 md:border-l">
      <div className="flex items-start justify-between gap-2 border-b px-3 py-2">
        <div className="flex min-w-0 items-start gap-2">
          <PersonAvatar name={name} image={person.image} color={person.profileColor} className="size-10" borderWidth={2} />
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold">{fullName || name}</h2>
            <p className="text-xs text-muted-foreground">{person.relation || (person.household ? "Household" : "Extended family")}</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {canEditDetails ? (
            <Button type="button" size="icon" variant="ghost" aria-label="Edit member" onClick={() => setEditing(true)}>
              <PencilIcon />
            </Button>
          ) : null}
          <Button type="button" size="icon" variant="ghost" aria-label="Collapse Tree member panel" onClick={() => setCollapsed(true)}>
            <PanelRightIcon />
          </Button>
          <Button type="button" size="icon" variant="ghost" aria-label="Close member panel" onClick={onClose}>
            <XIcon />
          </Button>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
        {loading ? <p className="text-sm text-muted-foreground">Loading details…</p> : null}
        {detail("Given name", record.givenName)}
        {detail("Middle name", record.middleName)}
        {detail("Family name", record.familyName)}
        {detail("Suffix", record.suffix)}
        {detail("Maiden name", record.maidenName)}
        {detail("Preferred name", record.preferredName)}
        {detail("Family title", record.familyTitle)}
        {detail("Gender", canonicalGender(record.sex) ?? record.sex)}
        {detail("Birth date", formatBirthDate(record.birthDate))}
        {detail("Phone", record.phone)}
        {detail("Email", record.email)}
        {detail("Alternate email", record.altEmail)}
        {detail("Living", person.living ? "Living" : "Deceased")}
        {member ? detail("Identity", member.kinship.replaceAll("_", " ")) : null}
        {claimed ? <p className="text-sm text-muted-foreground">Claimed account</p> : null}
        {canEdit && claimed && !isSelf ? (
          <p className="text-sm text-muted-foreground">This person updates their own profile.</p>
        ) : null}
        {isRoot ? null : (
          <Button type="button" variant="outline" size="sm" className="w-fit" onClick={onViewTree}>
            <GitBranchIcon />
            View tree
          </Button>
        )}
        {canEdit ? (
          <div className="flex flex-wrap gap-2 pt-1">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="icon" aria-label="Add relationship" title="Add relationship" disabled={pending}>
                  <UserPlusIcon />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem onSelect={() => onAddRelative("child")}>
                  <BabyIcon className="size-4" />
                  Child
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onAddRelative("sibling")}>
                  <UsersIcon className="size-4" />
                  Sibling
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onAddRelative("parent")}>
                  <UserRoundIcon className="size-4" />
                  Parent
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onAddRelative("spouse")}>
                  <HeartIcon className="size-4" />
                  Spouse
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {onMove ? (
              <Button type="button" variant="outline" size="sm" onClick={onMove} disabled={pending || local}>
                <MoveIcon />
                Move
              </Button>
            ) : null}
            {onRemove && !isSelf ? (
              <Button type="button" variant="outline" size="sm" onClick={onRemove} disabled={pending || local}>
                <UserMinusIcon />
                Remove
              </Button>
            ) : null}
            {onDelete && !isSelf && !claimed ? (
              <Button type="button" variant="destructive" size="sm" onClick={onDelete} disabled={pending || local}>
                <Trash2Icon />
                Delete
              </Button>
            ) : null}
          </div>
        ) : null}
        {local ? <p className="text-sm text-muted-foreground">Saving…</p> : (
          <Link href={`/people/${person.personId}`} className="text-sm text-muted-foreground underline-offset-2 hover:underline">
            Open profile
          </Link>
        )}
      </div>
      {editing && canEditDetails ? (
        <EditTreeMemberModal
          key={record.id}
          familyId={familyId}
          person={record}
          member={member}
          contact={member ? null : contact}
          open
          onOpenChange={setEditing}
          onSaved={onSaved}
        />
      ) : null}
    </aside>
  );
}
