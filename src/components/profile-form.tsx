"use client";

import { FormEvent, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useProfile, useUpdateProfile } from "@/hooks/use-me";

export function ProfileForm() {
  const profile = useProfile();
  const update = useUpdateProfile();
  const [givenName, setGivenName] = useState("");
  const [familyName, setFamilyName] = useState("");
  const [preferredName, setPreferredName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [phone, setPhone] = useState("");
  const [bio, setBio] = useState("");

  useEffect(() => {
    if (!profile.data) {
      return;
    }
    setGivenName(profile.data.givenName);
    setFamilyName(profile.data.familyName);
    setPreferredName(profile.data.preferredName);
    setBirthDate(profile.data.birthDate ?? "");
    setPhone(profile.data.phone);
    setBio(profile.data.bio);
  }, [profile.data]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await update.mutateAsync({
      givenName,
      familyName,
      preferredName,
      birthDate: birthDate || null,
      phone,
      bio,
    });
  }

  if (profile.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading profile…</p>;
  }
  if (profile.isError) {
    return <p className="text-sm text-destructive">Profile could not be loaded.</p>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your profile</CardTitle>
        <CardDescription>These details are used on your person record in each family.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" onSubmit={onSubmit}>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="givenName">Given name</Label>
              <Input id="givenName" value={givenName} onChange={(event) => setGivenName(event.target.value)} required />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="familyName">Family name</Label>
              <Input id="familyName" value={familyName} onChange={(event) => setFamilyName(event.target.value)} required />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="preferredName">Preferred name</Label>
            <Input id="preferredName" value={preferredName} onChange={(event) => setPreferredName(event.target.value)} />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="birthDate">Birth date</Label>
              <Input id="birthDate" type="date" value={birthDate} onChange={(event) => setBirthDate(event.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="phone">Phone</Label>
              <Input id="phone" value={phone} onChange={(event) => setPhone(event.target.value)} />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="bio">Bio</Label>
            <Textarea id="bio" value={bio} onChange={(event) => setBio(event.target.value)} />
          </div>
          {update.isError ? <p className="text-sm text-destructive">{update.error.message}</p> : null}
          {update.isSuccess ? <p className="text-sm text-muted-foreground">Profile saved.</p> : null}
          <Button type="submit" disabled={update.isPending}>
            Save profile
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
