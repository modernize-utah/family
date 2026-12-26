import { FamilySettingsPanel } from "@/components/family-settings-panel";

export const instant = false;

export default async function FamilySettingsPage({ params }: { params: Promise<{ familySlug: string }> }) {
  const { familySlug } = await params;
  return <FamilySettingsPanel familyId={familySlug} />;
}
