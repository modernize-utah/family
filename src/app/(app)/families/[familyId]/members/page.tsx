import { MembersPanel } from "@/components/members-panel";

export const instant = false;

export default async function FamilyMembersPage({ params }: { params: Promise<{ familyId: string }> }) {
  const { familyId } = await params;
  return <MembersPanel familyId={familyId} />;
}
