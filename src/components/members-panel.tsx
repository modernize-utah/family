"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ContactCardLink, TransferActions } from "@/components/contacts/transfer-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item";
import { Label } from "@/components/ui/label";
import { GenderSelect } from "@/components/gender-select";
import { SuffixMaidenNameFields } from "@/components/suffix-maiden-name-fields";
import { InfoPanel } from "@/components/member-info/info-panel";
import { MilestonesPanel } from "@/components/milestones-panel";
import { AddressesPanel } from "@/components/addresses-panel";
import {
  ACCESS_ROLES,
  canManageFamilyMembers,
  CHILD_KINSHIPS,
  HOUSEHOLD_KINSHIPS,
  isChildMember,
} from "@/server/family/constants";
import {
  useAddMember,
  useCreateChildAccount,
  useFamily,
  useFamilyMembers,
  useRemoveMember,
  useResendInvite,
  useSetChildPassword,
  useUpdateMember,
} from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";
import { familyPath, memberPath, personFullName, slugFromName } from "@/lib/slug";
import { householdName } from "@/lib/person-name";
import type { FamilyMember } from "@/server/family/types";

function memberName(member: FamilyMember) {
  return householdName(member.person);
}

function AddMemberForm({
  familySlug,
  pending,
  error,
  onSubmit,
}: {
  familySlug: string;
  pending: boolean;
  error?: string;
  onSubmit: (input: {
    givenName: string;
    middleName?: string;
    familyName: string;
    suffix?: string;
    maidenName?: string;
    slug?: string;
    email?: string;
    altEmail?: string;
    phone?: string;
    kinship: string;
    accessRole?: string;
    birthDate?: string;
    sex?: string;
    username?: string;
    password?: string;
    allowOauth?: boolean;
  }) => Promise<FamilyMember>;
}) {
  const router = useRouter();
  const [givenName, setGivenName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [familyName, setFamilyName] = useState("");
  const [suffix, setSuffix] = useState("");
  const [maidenName, setMaidenName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [email, setEmail] = useState("");
  const [altEmail, setAltEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [sex, setSex] = useState("");
  const [kinship, setKinship] = useState("child");
  const [accessRole, setAccessRole] = useState("viewer");
  const [createLogin, setCreateLogin] = useState(true);
  const [username, setUsername] = useState("");
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [password, setPassword] = useState("");
  const [allowOauth, setAllowOauth] = useState(false);
  const fullName = personFullName({ givenName, middleName, familyName });
  const previewSlug = slugTouched ? slug : fullName ? slugFromName(fullName) : "";
  const previewUsername = usernameTouched ? username : previewSlug;
  const childKinship = CHILD_KINSHIPS.has(kinship);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const member = await onSubmit({
      givenName,
      middleName: middleName || undefined,
      familyName,
      suffix: suffix || undefined,
      maidenName: maidenName || undefined,
      slug: previewSlug || undefined,
      email: email || undefined,
      altEmail: altEmail || undefined,
      phone: phone || undefined,
      birthDate: birthDate || undefined,
      sex: sex || undefined,
      kinship,
      accessRole,
      ...(childKinship && createLogin
        ? { username: previewUsername || undefined, password: password || undefined, allowOauth }
        : {}),
    });
    router.push(memberPath({ slug: familySlug, id: familySlug }, member.person));
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="givenName">Given name</Label>
        <Input id="givenName" value={givenName} onChange={(event) => setGivenName(event.target.value)} required />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="middleName">Middle name</Label>
        <Input id="middleName" value={middleName} onChange={(event) => setMiddleName(event.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="familyName">Family name</Label>
        <Input id="familyName" value={familyName} onChange={(event) => setFamilyName(event.target.value)} />
      </div>
      <SuffixMaidenNameFields
        suffix={suffix}
        maidenName={maidenName}
        onSuffixChange={setSuffix}
        onMaidenNameChange={setMaidenName}
      />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="memberSlug">Slug</Label>
        <Input
          id="memberSlug"
          value={previewSlug}
          onChange={(event) => {
            setSlugTouched(true);
            setSlug(event.target.value);
          }}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="sex">Gender</Label>
        <GenderSelect id="sex" value={sex} onChange={setSex} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="birthDate">Birth date</Label>
        <Input id="birthDate" type="date" value={birthDate} onChange={(event) => setBirthDate(event.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="phone">Phone</Label>
        <Input id="phone" value={phone} onChange={(event) => setPhone(event.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required={childKinship && createLogin && allowOauth}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="altEmail">Alternate email</Label>
        <Input id="altEmail" type="email" value={altEmail} onChange={(event) => setAltEmail(event.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="kinship">Identity</Label>
        <select
          id="kinship"
          className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
          value={kinship}
          onChange={(event) => setKinship(event.target.value)}
        >
          {HOUSEHOLD_KINSHIPS.filter((value) => value !== "other").map((value) => (
            <option key={value} value={value}>
              {value.replace("_", " ")}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="accessRole">Access</Label>
        <select
          id="accessRole"
          className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
          value={accessRole}
          onChange={(event) => setAccessRole(event.target.value)}
        >
          {ACCESS_ROLES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </div>
      {childKinship ? (
        <div className="flex flex-col gap-3 rounded-lg border border-input p-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={createLogin}
              onChange={(event) => setCreateLogin(event.target.checked)}
            />
            Create a Modernize Utah account for this child
          </label>
          {createLogin ? (
            <>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="childUsername">Username</Label>
                <Input
                  id="childUsername"
                  value={previewUsername}
                  onChange={(event) => {
                    setUsernameTouched(true);
                    setUsername(event.target.value);
                  }}
                  autoComplete="off"
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="childPassword">Password</Label>
                <Input
                  id="childPassword"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="new-password"
                  minLength={12}
                  required
                />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={allowOauth}
                  onChange={(event) => setAllowOauth(event.target.checked)}
                />
                Allow OAuth login
              </label>
              <p className="text-sm text-muted-foreground">
                {allowOauth
                  ? "The child signs in with Modernize Utah using this email, or with the username and password."
                  : "The child signs in with Modernize Utah using this username and password."}
              </p>
            </>
          ) : null}
        </div>
      ) : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <Button type="submit" disabled={pending}>
        Add member
      </Button>
    </form>
  );
}

function MemberEditor({
  member,
  familySlug,
  canEdit,
  canChangeAccess,
  isSelf,
  pending,
  error,
  onSave,
  onRemove,
  onResendInvite,
  onCreateAccount,
  onSetPassword,
  invitePending,
  inviteSent,
  accountPending,
  passwordPending,
}: {
  member: FamilyMember;
  familySlug: string;
  canEdit: boolean;
  canChangeAccess: boolean;
  isSelf: boolean;
  pending: boolean;
  error?: string;
  onSave: (input: {
    givenName?: string;
    middleName?: string;
    familyName?: string;
    suffix?: string;
    maidenName?: string;
    preferredName?: string;
    familyTitle?: string;
    slug?: string;
    altEmail?: string;
    phone?: string;
    birthDate?: string | null;
    sex?: string | null;
    kinship?: string;
    accessRole?: string;
  }) => Promise<FamilyMember>;
  onRemove: () => Promise<unknown>;
  onResendInvite?: () => Promise<unknown>;
  onCreateAccount?: (input: {
    username: string;
    password: string;
    email?: string;
    allowOauth?: boolean;
  }) => Promise<unknown>;
  onSetPassword?: (password: string) => Promise<unknown>;
  invitePending?: boolean;
  inviteSent?: boolean;
  accountPending?: boolean;
  passwordPending?: boolean;
}) {
  const router = useRouter();
  const claimed = Boolean(member.person.userId);
  const canEditDetails = isSelf || (canEdit && !claimed);
  const canSave = canEdit || isSelf;
  const canChangeIdentity = canEdit || (isSelf && !isChildMember(member));
  const [givenName, setGivenName] = useState(member.person.givenName);
  const [middleName, setMiddleName] = useState(member.person.middleName);
  const [familyName, setFamilyName] = useState(member.person.familyName);
  const [suffix, setSuffix] = useState(member.person.suffix ?? "");
  const [maidenName, setMaidenName] = useState(member.person.maidenName ?? "");
  const [preferredName, setPreferredName] = useState(member.person.preferredName ?? "");
  const [familyTitle, setFamilyTitle] = useState(member.person.familyTitle ?? "");
  const [slug, setSlug] = useState(member.person.slug);
  const [altEmail, setAltEmail] = useState(member.person.altEmail);
  const [phone, setPhone] = useState(member.person.phone);
  const [birthDate, setBirthDate] = useState(member.person.birthDate ?? "");
  const [sex, setSex] = useState(member.person.sex ?? "");
  const [kinship, setKinship] = useState(member.kinship);
  const [accessRole, setAccessRole] = useState(member.accessRole);
  const [username, setUsername] = useState(member.person.username || member.person.slug);
  const [password, setPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [email, setEmail] = useState(member.person.email ?? "");
  const [allowOauth, setAllowOauth] = useState(false);
  const childKinship = CHILD_KINSHIPS.has(member.kinship);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const updated = await onSave({
      ...(canEditDetails
        ? {
            givenName,
            middleName,
            familyName,
            suffix,
            maidenName,
            preferredName,
            familyTitle,
            altEmail,
            phone,
            birthDate: birthDate || null,
            sex: sex || null,
          }
        : {}),
      slug,
      ...(canChangeIdentity ? { kinship } : {}),
      ...(canChangeAccess ? { accessRole } : {}),
    });
    router.replace(memberPath({ slug: familySlug, id: familySlug }, updated.person));
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-medium">{memberName(member)}</h2>
        {member.pendingInvite ? <Badge variant="secondary">Invite pending</Badge> : null}
        {canSave ? (
          <div className="ml-auto">
            <ContactCardLink familyId={familySlug} personId={member.personId} />
          </div>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">
        {member.person.email ? member.person.email : "No email on file"}
        {claimed ? " · Claimed account" : ""}
        {member.person.username ? ` · Username ${member.person.username}` : ""}
      </p>
      {canEditDetails ? (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editGivenName">Given name</Label>
              <Input id="editGivenName" value={givenName} onChange={(event) => setGivenName(event.target.value)} required />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editMiddleName">Middle name</Label>
              <Input id="editMiddleName" value={middleName} onChange={(event) => setMiddleName(event.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editFamilyName">Family name</Label>
              <Input id="editFamilyName" value={familyName} onChange={(event) => setFamilyName(event.target.value)} />
            </div>
          </div>
          <SuffixMaidenNameFields
            idPrefix="edit"
            suffix={suffix}
            maidenName={maidenName}
            onSuffixChange={setSuffix}
            onMaidenNameChange={setMaidenName}
          />
          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editPreferredName">Preferred name</Label>
              <Input id="editPreferredName" value={preferredName} onChange={(event) => setPreferredName(event.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editFamilyTitle">Family title</Label>
              <Input
                id="editFamilyTitle"
                value={familyTitle}
                maxLength={80}
                placeholder="Dad, Mom"
                onChange={(event) => setFamilyTitle(event.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editPhone">Phone</Label>
              <Input id="editPhone" value={phone} onChange={(event) => setPhone(event.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editAltEmail">Alternate email</Label>
              <Input id="editAltEmail" type="email" value={altEmail} onChange={(event) => setAltEmail(event.target.value)} />
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editBirthDate">Birth date</Label>
              <Input id="editBirthDate" type="date" value={birthDate} onChange={(event) => setBirthDate(event.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editSex">Gender</Label>
              <GenderSelect id="editSex" value={sex} onChange={setSex} />
            </div>
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-1 text-sm text-muted-foreground">
          {member.person.suffix ? <p>Suffix: {member.person.suffix}</p> : null}
          {member.person.maidenName ? <p>Maiden name: {member.person.maidenName}</p> : null}
          <p>
            {member.person.phone ? `${member.person.phone} · ` : ""}
            {member.person.birthDate ?? ""}
          </p>
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="editSlug">Slug</Label>
        <Input
          id="editSlug"
          value={slug}
          onChange={(event) => setSlug(event.target.value)}
          disabled={!canSave}
        />
      </div>
      {canChangeIdentity ? (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="editKinship">Identity</Label>
            <select
              id="editKinship"
              className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
              value={kinship}
              onChange={(event) => setKinship(event.target.value)}
            >
              {HOUSEHOLD_KINSHIPS.map((value) => (
                <option key={value} value={value}>
                  {value.replace("_", " ")}
                </option>
              ))}
            </select>
          </div>
          {canChangeAccess ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editAccess">Access</Label>
              <select
                id="editAccess"
                className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                value={accessRole}
                onChange={(event) => setAccessRole(event.target.value)}
              >
                {ACCESS_ROLES.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
      ) : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        {canSave ? (
          <Button type="submit" disabled={pending}>
            Save member
          </Button>
        ) : null}
        {canEdit ? (
          <Button type="button" variant="outline" onClick={() => onRemove()} disabled={pending}>
            Remove
          </Button>
        ) : null}
        {canEdit && member.pendingInvite && onResendInvite ? (
          <Button type="button" variant="outline" onClick={() => onResendInvite()} disabled={pending || invitePending}>
            {invitePending ? "Sending invite…" : "Send invite email"}
          </Button>
        ) : null}
        {inviteSent ? <p className="text-sm text-muted-foreground">Invite email sent.</p> : null}
        <Button asChild variant="ghost">
          <Link href={`/people/${member.personId}`}>Open profile</Link>
        </Button>
      </div>
      {canEdit && childKinship && !claimed && !member.person.username && onCreateAccount ? (
        <div className="flex flex-col gap-3 rounded-lg border border-input p-3">
          <p className="text-sm font-medium">Create a Modernize Utah account</p>
          <p className="text-sm text-muted-foreground">
            {allowOauth
              ? "This child signs in with Modernize Utah using the email, or with the username and password you set."
              : "This child signs in with Modernize Utah using the username and password you set."}
          </p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="createChildEmail">Email</Label>
            <Input
              id="createChildEmail"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="off"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="createChildUsername">Username</Label>
            <Input
              id="createChildUsername"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="off"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="createChildPassword">Password</Label>
            <Input
              id="createChildPassword"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              minLength={12}
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={allowOauth}
              onChange={(event) => setAllowOauth(event.target.checked)}
            />
            Allow OAuth login
          </label>
          <Button
            type="button"
            variant="outline"
            disabled={pending || accountPending || !username || password.length < 12 || (allowOauth && !email)}
            onClick={() => onCreateAccount({ username, password, email: email || undefined, allowOauth })}
          >
            {accountPending ? "Creating account…" : "Create account"}
          </Button>
        </div>
      ) : null}
      {canEdit && childKinship && member.person.username && onSetPassword ? (
        <div className="flex flex-col gap-3 rounded-lg border border-input p-3">
          <p className="text-sm font-medium">Child sign-in password</p>
          <p className="text-sm text-muted-foreground">
            Set the Modernize Utah password this child uses with the parent email and username{" "}
            {member.person.username}.
          </p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="setChildPassword">New password</Label>
            <Input
              id="setChildPassword"
              type="password"
              value={nextPassword}
              onChange={(event) => setNextPassword(event.target.value)}
              autoComplete="new-password"
              minLength={12}
            />
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={pending || passwordPending || nextPassword.length < 12}
            onClick={async () => {
              setPasswordSaved(false);
              await onSetPassword(nextPassword);
              setNextPassword("");
              setPasswordSaved(true);
            }}
          >
            {passwordPending ? "Saving password…" : "Set password"}
          </Button>
          {passwordSaved ? <p className="text-sm text-muted-foreground">Password saved.</p> : null}
        </div>
      ) : null}
    </form>
  );
}

export function MembersPanel({
  familyId,
  memberSlug,
}: {
  familyId: string;
  memberSlug?: string;
}) {
  const router = useRouter();
  const family = useFamily(familyId);
  const members = useFamilyMembers(familyId);
  const me = useMe();
  const add = useAddMember(familyId);
  const update = useUpdateMember(familyId);
  const remove = useRemoveMember(familyId);
  const resendInvite = useResendInvite(familyId);
  const createAccount = useCreateChildAccount(familyId);
  const setPassword = useSetChildPassword(familyId);
  const [inviteSent, setInviteSent] = useState(false);
  const self = members.data?.find((member) => member.personId === me.data?.person.id);
  const canEdit = Boolean(self && canManageFamilyMembers(self));
  const selected = useMemo(
    () => members.data?.find((member) => member.person.slug === memberSlug || member.personId === memberSlug),
    [members.data, memberSlug],
  );
  const familySlug = family.data?.slug || familyId;
  const adding = !memberSlug;

  if (family.isLoading || members.isLoading || me.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading members…</p>;
  }
  if (family.isError || !family.data) {
    return <p className="text-sm text-destructive">Family could not be loaded.</p>;
  }
  if (memberSlug && members.data && !selected) {
    return <p className="text-sm text-destructive">Member could not be loaded.</p>;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,18rem)_1fr]">
      <Card>
        <CardHeader>
          <CardTitle>Members</CardTitle>
          <CardDescription>Select a person to update them.</CardDescription>
          {canEdit ? (
            <div className="mt-2 flex flex-wrap gap-2">
              <TransferActions familyId={familySlug} section="members" />
            </div>
          ) : null}
        </CardHeader>
        <CardContent>
          <ItemGroup>
            {canEdit ? (
              <Item asChild variant={adding ? "muted" : "outline"} size="sm">
                <Link href={`${familyPath(family.data)}/members`}>
                  <ItemContent>
                    <ItemTitle>Add a member</ItemTitle>
                    <ItemDescription>Add a partner or child to this household.</ItemDescription>
                  </ItemContent>
                </Link>
              </Item>
            ) : null}
            {members.data?.map((member) => {
              const active = selected?.personId === member.personId;
              return (
                <Item key={member.id} asChild variant={active ? "muted" : "outline"} size="sm">
                  <Link href={memberPath(family.data, member.person)}>
                    <ItemContent>
                      <ItemTitle>{memberName(member)}</ItemTitle>
                      <ItemDescription>
                        {member.kinship} · {member.accessRole}
                        {member.pendingInvite ? " · Invite pending" : ""}
                      </ItemDescription>
                    </ItemContent>
                  </Link>
                </Item>
              );
            })}
          </ItemGroup>
        </CardContent>
      </Card>
      <div className="flex min-w-0 flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{adding ? "Add a member" : "Update member"}</CardTitle>
          <CardDescription>
            {adding
              ? "Add a partner or child. If they already have an immediate family, attach that family from Extended Family. For a child, you can create a Modernize Utah account."
              : "Change details, identity, access, or the URL slug for this family member."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {adding ? (
            canEdit ? (
              <AddMemberForm
                familySlug={familySlug}
                pending={add.isPending}
                error={add.isError ? add.error.message : undefined}
                onSubmit={async (input) => {
                  const result = await add.mutateAsync(input);
                  return result.member;
                }}
              />
            ) : (
              <p className="text-sm text-muted-foreground">You can view members, but you cannot add people.</p>
            )
          ) : selected ? (
            <MemberEditor
              key={selected.personId}
              member={selected}
              familySlug={familySlug}
              canEdit={Boolean(canEdit)}
              canChangeAccess={self?.accessRole === "owner" && Boolean(self && !isChildMember(self))}
              isSelf={selected.personId === me.data?.person.id}
              pending={
                update.isPending ||
                remove.isPending ||
                resendInvite.isPending ||
                createAccount.isPending ||
                setPassword.isPending
              }
              error={
                update.isError
                  ? update.error.message
                  : remove.isError
                    ? remove.error.message
                    : resendInvite.isError
                      ? resendInvite.error.message
                      : createAccount.isError
                        ? createAccount.error.message
                        : setPassword.isError
                          ? setPassword.error.message
                          : undefined
              }
              invitePending={resendInvite.isPending}
              inviteSent={inviteSent}
              accountPending={createAccount.isPending}
              passwordPending={setPassword.isPending}
              onSave={(input) => update.mutateAsync({ personId: selected.personId, ...input }).then((result) => result.member)}
              onRemove={async () => {
                await remove.mutateAsync(selected.personId);
                router.push(`${familyPath(family.data!)}/members`);
              }}
              onResendInvite={async () => {
                setInviteSent(false);
                await resendInvite.mutateAsync(selected.personId);
                setInviteSent(true);
              }}
              onCreateAccount={async (input) => {
                await createAccount.mutateAsync({ personId: selected.personId, ...input });
              }}
              onSetPassword={async (password) => {
                await setPassword.mutateAsync({ personId: selected.personId, password });
              }}
            />
          ) : null}
          {selected ? (
            <div className="mt-6">
              <AddressesPanel
                familyId={family.data.id}
                personId={selected.personId}
                canEdit={
                  selected.personId === me.data?.person.id ||
                  Boolean(canEdit && !selected.person.userId)
                }
              />
            </div>
          ) : null}
        </CardContent>
      </Card>
      {selected ? <MilestonesPanel key={`milestones-${selected.personId}`} personId={selected.personId} /> : null}
      {selected ? <InfoPanel key={selected.personId} personId={selected.personId} /> : null}
      </div>
    </div>
  );
}
