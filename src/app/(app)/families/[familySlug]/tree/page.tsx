import { FamilyTree } from "@/components/family-tree";

export const instant = false;

export default async function FamilyTreePage({ params }: { params: Promise<{ familySlug: string }> }) {
  const { familySlug } = await params;
  return <FamilyTree familyId={familySlug} />;
}
