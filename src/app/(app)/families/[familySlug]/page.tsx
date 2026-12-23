import { FamilyHome } from "@/components/family-home";

export const instant = false;

export default async function FamilyPage({ params }: { params: Promise<{ familySlug: string }> }) {
  const { familySlug } = await params;
  return <FamilyHome familyId={familySlug} />;
}
