"use client";

import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GenderSelect } from "@/components/gender-select";
import { SuffixMaidenNameFields } from "@/components/suffix-maiden-name-fields";
import { ProfileColorPicker } from "@/components/profile-color-picker";
import { ProfilePicUploader } from "@/components/profile-pic-uploader";
import { AddressesPanel } from "@/components/addresses-panel";
import { useMe, useProfile, useUpdateProfile } from "@/hooks/use-me";
import { profileColorOrNull } from "@/lib/person-avatar";
import { householdName } from "@/lib/person-name";
import type { Profile } from "@/server/profile/types";

function ProfileFields({
  profile,
  slug,
  canSavePhoto,
}: {
  profile: Profile;
  slug: string;
  canSavePhoto: boolean;
}) {
  const update = useUpdateProfile();
  const [givenName, setGivenName] = useState(profile.givenName);
  const [middleName, setMiddleName] = useState(profile.middleName);
  const [familyName, setFamilyName] = useState(profile.familyName);
  const [suffix, setSuffix] = useState(profile.suffix ?? "");
  const [maidenName, setMaidenName] = useState(profile.maidenName ?? "");
  const [preferredName, setPreferredName] = useState(profile.preferredName);
  const [familyTitle, setFamilyTitle] = useState(profile.familyTitle ?? "");
  const [birthDate, setBirthDate] = useState(profile.birthDate ?? "");
  const [sex, setSex] = useState(profile.sex ?? "");
  const [phone, setPhone] = useState(profile.phone);
  const [altEmail, setAltEmail] = useState(profile.altEmail);
  const [personSlug, setPersonSlug] = useState(slug);
  const [profileColor, setProfileColor] = useState(profileColorOrNull(profile.profileColor));

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await update.mutateAsync({
      givenName,
      middleName,
      familyName,
      suffix,
      maidenName,
      preferredName,
      familyTitle,
      birthDate: birthDate || null,
      sex: sex || null,
      phone,
      altEmail,
      slug: personSlug,
      profileColor,
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Details</CardTitle>
        <CardDescription>These details are used on your person record in each family.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ProfilePicUploader
          image={profile.image}
          name={householdName(profile, "A")}
          color={profileColor}
          disabled={!canSavePhoto}
        />
        <form className="flex flex-col gap-3" onSubmit={onSubmit}>
          <ProfileColorPicker value={profileColor} onChange={setProfileColor} />
          <div className="grid gap-3 md:grid-cols-3">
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
              <Input id="familyName" value={familyName} onChange={(event) => setFamilyName(event.target.value)} required />
            </div>
          </div>
          <SuffixMaidenNameFields
            suffix={suffix}
            maidenName={maidenName}
            onSuffixChange={setSuffix}
            onMaidenNameChange={setMaidenName}
          />
          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="preferredName">Preferred name</Label>
              <Input id="preferredName" value={preferredName} onChange={(event) => setPreferredName(event.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="familyTitle">Family title</Label>
              <Input
                id="familyTitle"
                value={familyTitle}
                maxLength={80}
                placeholder="Dad, Mom"
                aria-describedby="familyTitleHelp"
                onChange={(event) => setFamilyTitle(event.target.value)}
              />
              <p id="familyTitleHelp" className="text-xs text-muted-foreground">
                Your immediate family sees this in place of your first or preferred name.
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="personSlug">Slug</Label>
            <Input id="personSlug" value={personSlug} onChange={(event) => setPersonSlug(event.target.value)} />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sex">Gender</Label>
              <GenderSelect id="sex" value={sex} onChange={setSex} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="birthDate">Birth date</Label>
              <Input id="birthDate" type="date" value={birthDate} onChange={(event) => setBirthDate(event.target.value)} />
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="phone">Phone</Label>
              <Input id="phone" value={phone} onChange={(event) => setPhone(event.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="altEmail">Alternate email</Label>
              <Input id="altEmail" type="email" value={altEmail} onChange={(event) => setAltEmail(event.target.value)} />
            </div>
          </div>
          {update.isError ? <p className="text-sm text-destructive">{update.error.message}</p> : null}
          {update.isSuccess ? <p className="text-sm text-muted-foreground">Details saved.</p> : null}
          <Button type="submit" disabled={update.isPending}>
            Save details
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function ProfileForm() {
  const profile = useProfile();
  const me = useMe();

  if (profile.isLoading || me.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading profile…</p>;
  }
  if (profile.isError || !profile.data) {
    return <p className="text-sm text-destructive">Profile could not be loaded.</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      <ProfileFields
        key={profile.data.id}
        profile={profile.data}
        slug={me.data?.person.slug ?? ""}
        canSavePhoto={Boolean(me.data?.person.userId)}
      />
      <AddressesPanel canEdit />
    </div>
  );
}
