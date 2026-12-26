import { InheritedFieldsPanel } from "@/components/inherited-fields-panel";

export const instant = false;

export default async function FamilyInheritedFieldsPage({ params }: { params: Promise<{ familySlug: string }> }) {
  const { familySlug } = await params;
  return <InheritedFieldsPanel familyId={familySlug} />;
}
