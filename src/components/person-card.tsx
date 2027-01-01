"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CustomFieldValueDisplay } from "@/components/custom-field-value";
import { FavoritesList } from "@/components/favorites-list";
import { InfoPanel } from "@/components/member-info/info-panel";
import { InterestsList } from "@/components/interests-list";
import { MilestonesList } from "@/components/milestones-list";
import { SecretFieldValue } from "@/components/secret-reveal";
import { useOpenDm } from "@/hooks/use-chat";
import { usePerson } from "@/hooks/use-families";
import { PersonAvatar } from "@/components/person-avatar";
import { BiographyHtml } from "@/components/biography-html";
import { OpenFamilyLink } from "@/components/open-family-link";
import { canonicalGender } from "@/server/family/person-fields";
import { useMe } from "@/hooks/use-me";
import { formatBirthDate } from "@/lib/birth-date";
import { fullNameWithSuffix, visiblePersonName } from "@/lib/person-name";

function detail(label: string, value: string | null | undefined) {
  if (!value) {
    return null;
  }
  return (
    <p className="text-sm">
      <span className="text-muted-foreground">{label}: </span>
      {value}
    </p>
  );
}

export function PersonCard({ personId }: { personId: string }) {
  const person = usePerson(personId);
  const me = useMe();
  const openDm = useOpenDm();
  const router = useRouter();
  if (person.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading person…</p>;
  }
  if (person.isError || !person.data) {
    return <p className="text-sm text-destructive">Person could not be loaded.</p>;
  }

  const { person: record, profile, families, relationships, customFields, favorites, interests, milestones } = person.data;
  const name = visiblePersonName(record);
  const fullName = fullNameWithSuffix(record);
  const showFullName = Boolean(record.householdName && fullName && fullName !== name);
  const canMessage = Boolean(record.userId) && record.id !== me.data?.person.id;

  async function onMessage() {
    const conversation = await openDm.mutateAsync(record.id);
    router.push(`/messages/${conversation.id}`);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <PersonAvatar name={name} image={profile?.image} color={record.profileColor} className="size-14" />
          <div>
          <h1 className="text-2xl font-semibold">
            {name}
          </h1>
          <p className="text-sm text-muted-foreground">
            {record.userId ? "Claimed account" : "No account yet"}
            {record.email ? ` · ${record.email}` : ""}
          </p>
          </div>
        </div>
        {canMessage ? (
          <Button type="button" onClick={onMessage} disabled={openDm.isPending}>
            Message
          </Button>
        ) : null}
      </div>
      {openDm.isError ? <p className="text-sm text-destructive">{openDm.error.message}</p> : null}
      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-1">
          {showFullName ? (
            detail("Full name", fullName)
          ) : (
            <>
              {detail("Middle name", record.middleName)}
              {detail("Suffix", record.suffix)}
            </>
          )}
          {detail("Maiden name", record.maidenName)}
          {detail("Gender", canonicalGender(record.sex) ?? record.sex)}
          {detail("Birth date", formatBirthDate(record.birthDate))}
          {detail("Phone", record.phone)}
          {detail("Alternate email", record.altEmail)}
          {!showFullName && !record.middleName && !record.suffix && !record.maidenName && !record.sex && !record.birthDate && !record.phone && !record.altEmail ? (
            <p className="text-sm text-muted-foreground">No extra details recorded yet.</p>
          ) : null}
        </CardContent>
      </Card>
      <InfoPanel personId={record.id} />
      {profile?.bio ? (
        <Card>
          <CardHeader>
            <CardTitle>Biography</CardTitle>
          </CardHeader>
          <CardContent>
            <BiographyHtml html={profile.bio} />
          </CardContent>
        </Card>
      ) : null}
      {favorites && favorites.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Favorite things</CardTitle>
          </CardHeader>
          <CardContent>
            <FavoritesList favorites={favorites} />
          </CardContent>
        </Card>
      ) : null}
      {interests && interests.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Interested In</CardTitle>
          </CardHeader>
          <CardContent>
            <InterestsList interests={interests} />
          </CardContent>
        </Card>
      ) : null}
      {milestones && milestones.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Milestones</CardTitle>
          </CardHeader>
          <CardContent>
            <MilestonesList milestones={milestones} />
          </CardContent>
        </Card>
      ) : null}
      {customFields && customFields.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Custom fields</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {customFields.map((field) => (
              <div key={field.id} className="flex flex-col gap-1">
                <p className="text-sm text-muted-foreground">{field.label}</p>
                {field.secret ? (
                  <SecretFieldValue
                    fieldId={field.id}
                    label={field.label}
                    value={field.value}
                    valueKind={field.valueKind}
                    unlocked={person.data.unlocked}
                  />
                ) : (
                  <CustomFieldValueDisplay value={field.value} valueKind={field.valueKind} />
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
      {families.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Immediate family</CardTitle>
            <CardDescription>Each person belongs to one immediate family.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {families.map((family) => (
              <OpenFamilyLink key={family.id} family={family} />
            ))}
          </CardContent>
        </Card>
      ) : null}
      {relationships.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Relationships</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {relationships.map((relationship) => (
              <p key={relationship.id} className="text-sm">
                {relationship.type.replace("_", " ")} · {relationship.subtype}
              </p>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
