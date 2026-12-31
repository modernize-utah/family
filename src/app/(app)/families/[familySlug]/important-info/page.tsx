import { FamilyInfoPanel } from "@/components/member-info/family-info-panel";

export const instant = false;

export default async function FamilyImportantInfoPage({ params }: { params: Promise<{ familySlug: string }> }) {
  const { familySlug } = await params;
  return <FamilyInfoPanel familyId={familySlug} />;
}
