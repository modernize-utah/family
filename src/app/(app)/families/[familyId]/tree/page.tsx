import { FamilyTree } from "@/components/family-tree";

export const instant = false;

export default async function FamilyTreePage({ params }: { params: Promise<{ familyId: string }> }) {
  const { familyId } = await params;
  return <FamilyTree familyId={familyId} />;
}
