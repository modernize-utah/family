import { notFound } from "next/navigation";
import { io } from "next/cache";
import { BiographyHtml } from "@/components/biography-html";
import { CustomFieldValueDisplay } from "@/components/custom-field-value";
import { FavoritesList } from "@/components/favorites-list";
import { InfoSheet } from "@/components/member-info/info-display";
import { listPublicInfo } from "@/server/member-info/member-info-service";
import { InterestsList } from "@/components/interests-list";
import { MilestonesList } from "@/components/milestones-list";
import { getFieldsService } from "@/server/composition";
import { formatBirthDate } from "@/lib/birth-date";
import { hasDatabase } from "@/server/db/client";

export const instant = false;

export default async function PublicProfilePage({ params }: { params: Promise<{ slug: string }> }) {
  await io();
  const { slug } = await params;
  if (!hasDatabase()) {
    notFound();
  }
  let profile;
  try {
    profile = await getFieldsService().publicProfile(slug);
  } catch {
    notFound();
  }

  const info = await listPublicInfo(slug);
  const details = [
    ["Given name", profile.givenName],
    ["Middle name", profile.middleName],
    ["Family name", profile.familyName],
    ["Suffix", profile.suffix],
    ["Maiden name", profile.maidenName],
    ["Birth date", formatBirthDate(profile.birthDate)],
    ["Gender", profile.sex],
    ["Phone", profile.phone],
    ["Alternate email", profile.altEmail],
    ["Email", profile.email],
  ].filter((entry) => Boolean(entry[1]));

  return (
    <main id="main" className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 p-6">
      <div>
        <p className="text-sm text-muted-foreground">Public profile</p>
        <h1 className="text-2xl font-semibold">{profile.displayName}</h1>
      </div>
      {details.length > 0 ? (
        <section className="flex flex-col gap-1">
          {details.map(([label, value]) => (
            <p key={label} className="text-sm">
              <span className="text-muted-foreground">{label}: </span>
              {value}
            </p>
          ))}
        </section>
      ) : null}
      {profile.bio ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">Biography</h2>
          <BiographyHtml html={profile.bio} />
        </section>
      ) : null}
      {profile.favorites.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">Favorite things</h2>
          <FavoritesList favorites={profile.favorites} />
        </section>
      ) : null}
      {profile.interests.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">Interested In</h2>
          <InterestsList interests={profile.interests} />
        </section>
      ) : null}
      {profile.milestones.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">Milestones</h2>
          <MilestonesList milestones={profile.milestones} slug={slug} />
        </section>
      ) : null}
      {info.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">More about {profile.displayName}</h2>
          <InfoSheet entries={info} />
        </section>
      ) : null}
      {profile.customFields.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">Public fields</h2>
          {profile.customFields.map((field) => (
            <div key={field.id} className="flex flex-col gap-1">
              <p className="text-sm text-muted-foreground">{field.label}</p>
              <CustomFieldValueDisplay value={field.value} valueKind={field.valueKind} />
            </div>
          ))}
        </section>
      ) : null}
    </main>
  );
}
