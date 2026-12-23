import { FamilyHome } from "@/components/family-home";

export const instant = false;

export default async function FamilyPage({ params }: { params: Promise<{ familyId: string }> }) {
  const { familyId } = await params;
  return <FamilyHome familyId={familyId} />;
}
