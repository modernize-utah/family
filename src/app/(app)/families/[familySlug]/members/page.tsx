import { MembersPanel } from "@/components/members-panel";

export const instant = false;

export default async function FamilyMembersPage({ params }: { params: Promise<{ familySlug: string }> }) {
  const { familySlug } = await params;
  return <MembersPanel familyId={familySlug} />;
}
