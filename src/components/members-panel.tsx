"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GenderSelect } from "@/components/gender-select";
import { ACCESS_ROLES, KINSHIPS } from "@/server/family/constants";
import { useAddMember, useFamilyMembers, useRemoveMember, useUpdateMember } from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";
import type { FamilyMember } from "@/server/family/types";

function MemberDetailsEditor({
  member,
  onSave,
  pending,
}: {
  member: FamilyMember;
  onSave: (input: {
    givenName: string;
    middleName: string;
    familyName: string;
    altEmail: string;
    phone: string;
    birthDate: string | null;
    sex: string | null;
  }) => Promise<unknown>;
  pending: boolean;
}) {
  const [givenName, setGivenName] = useState(member.person.givenName);
  const [middleName, setMiddleName] = useState(member.person.middleName);
  const [familyName, setFamilyName] = useState(member.person.familyName);
  const [altEmail, setAltEmail] = useState(member.person.altEmail);
  const [phone, setPhone] = useState(member.person.phone);
  const [birthDate, setBirthDate] = useState(member.person.birthDate ?? "");
  const [sex, setSex] = useState(member.person.sex ?? "");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await onSave({
      givenName,
      middleName,
      familyName,
      altEmail,
      phone,
      birthDate: birthDate || null,
      sex: sex || null,
    });
  }

  return (
    <form className="grid gap-2 md:grid-cols-2" onSubmit={onSubmit}>
      <Input aria-label="Given name" value={givenName} onChange={(event) => setGivenName(event.target.value)} required />
      <Input aria-label="Middle name" value={middleName} onChange={(event) => setMiddleName(event.target.value)} />
      <Input aria-label="Family name" value={familyName} onChange={(event) => setFamilyName(event.target.value)} />
      <Input aria-label="Phone" value={phone} onChange={(event) => setPhone(event.target.value)} />
      <Input aria-label="Alternate email" type="email" value={altEmail} onChange={(event) => setAltEmail(event.target.value)} />
      <Input aria-label="Birth date" type="date" value={birthDate} onChange={(event) => setBirthDate(event.target.value)} />
      <GenderSelect id={`gender-${member.personId}`} value={sex} onChange={setSex} />
      <Button type="submit" size="sm" disabled={pending}>
        Save details
      </Button>
    </form>
  );
}

export function MembersPanel({ familyId }: { familyId: string }) {
  const members = useFamilyMembers(familyId);
  const me = useMe();
  const add = useAddMember(familyId);
  const update = useUpdateMember(familyId);
  const remove = useRemoveMember(familyId);
  const self = members.data?.find((member) => member.personId === me.data?.person.id);
  const canEdit = self?.accessRole === "owner" || self?.accessRole === "editor";
  const [givenName, setGivenName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [familyName, setFamilyName] = useState("");
  const [email, setEmail] = useState("");
  const [altEmail, setAltEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [sex, setSex] = useState("");
  const [kinship, setKinship] = useState("child");
  const [accessRole, setAccessRole] = useState("viewer");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await add.mutateAsync({
      givenName,
      middleName: middleName || undefined,
      familyName,
      email: email || undefined,
      altEmail: altEmail || undefined,
      phone: phone || undefined,
      birthDate: birthDate || undefined,
      sex: sex || undefined,
      kinship,
      accessRole,
    });
    setGivenName("");
    setMiddleName("");
    setFamilyName("");
    setEmail("");
    setAltEmail("");
    setPhone("");
    setBirthDate("");
    setSex("");
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_1fr]">
      {canEdit ? (
        <Card>
          <CardHeader>
            <CardTitle>Add a member</CardTitle>
            <CardDescription>Email attaches someone already in the system, or creates a pending invite.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="flex flex-col gap-3" onSubmit={onSubmit}>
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
                <Input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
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
                  {KINSHIPS.map((value) => (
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
              {add.isError ? <p className="text-sm text-destructive">{add.error.message}</p> : null}
              <Button type="submit" disabled={add.isPending}>
                Add member
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Members</CardTitle>
          <CardDescription>Change identity or access for people in this family.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {members.data?.map((member) => (
            <article key={member.id} className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <div className="flex items-center justify-between gap-3">
                <Link href={`/people/${member.personId}`} className="font-medium hover:underline">
                  {member.person.displayName || `${member.person.givenName} ${member.person.familyName}`.trim()}
                </Link>
                {member.pendingInvite ? <Badge variant="secondary">Invite pending</Badge> : null}
              </div>
              <p className="text-sm text-muted-foreground">
                {member.kinship} · {member.accessRole}
                {member.person.email ? ` · ${member.person.email}` : ""}
                {member.person.phone ? ` · ${member.person.phone}` : ""}
                {member.person.birthDate ? ` · ${member.person.birthDate}` : ""}
              </p>
              {canEdit ? (
                <div className="flex flex-wrap gap-2">
                  <select
                    className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                    value={member.kinship}
                    onChange={(event) => update.mutate({ personId: member.personId, kinship: event.target.value })}
                  >
                    {KINSHIPS.map((value) => (
                      <option key={value} value={value}>
                        {value.replace("_", " ")}
                      </option>
                    ))}
                  </select>
                  {self?.accessRole === "owner" ? (
                    <select
                      className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                      value={member.accessRole}
                      onChange={(event) => update.mutate({ personId: member.personId, accessRole: event.target.value })}
                    >
                      {ACCESS_ROLES.map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => remove.mutate(member.personId)}
                  >
                    Remove
                  </Button>
                </div>
              ) : null}
              {canEdit && !member.person.userId ? (
                <MemberDetailsEditor
                  member={member}
                  pending={update.isPending}
                  onSave={(input) => update.mutateAsync({ personId: member.personId, ...input })}
                />
              ) : null}
            </article>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
