import { MembersPanel } from "@/components/members-panel";

export const instant = false;

export default async function FamilyMemberPage({
  params,
}: {
  params: Promise<{ familySlug: string; memberSlug: string }>;
}) {
  const { familySlug, memberSlug } = await params;
  return <MembersPanel familyId={familySlug} memberSlug={memberSlug} />;
}
