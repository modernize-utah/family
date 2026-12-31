"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GenderSelect } from "@/components/gender-select";
import { SuffixMaidenNameFields } from "@/components/suffix-maiden-name-fields";
import { useCompleteOnboarding } from "@/hooks/use-me";

export function OnboardingForm() {
  const router = useRouter();
  const complete = useCompleteOnboarding();
  const [givenName, setGivenName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [familyName, setFamilyName] = useState("");
  const [suffix, setSuffix] = useState("");
  const [maidenName, setMaidenName] = useState("");
  const [preferredName, setPreferredName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [sex, setSex] = useState("");
  const [phone, setPhone] = useState("");
  const [altEmail, setAltEmail] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await complete.mutateAsync({
      givenName,
      middleName,
      familyName,
      suffix: suffix || undefined,
      maidenName: maidenName || undefined,
      preferredName,
      birthDate: birthDate || null,
      sex: sex || null,
      phone,
      altEmail,
    });
    router.push("/home");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Create your profile</CardTitle>
        <CardDescription>Tell us who you are before you create or join a family.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" onSubmit={onSubmit}>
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
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="preferredName">Preferred name</Label>
            <Input id="preferredName" value={preferredName} onChange={(event) => setPreferredName(event.target.value)} />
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
          {complete.isError ? <p className="text-sm text-destructive">{complete.error.message}</p> : null}
          <Button type="submit" disabled={complete.isPending}>
            Save profile
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
