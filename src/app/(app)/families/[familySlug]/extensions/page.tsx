import { ExtensionsPanel } from "@/components/extensions-panel";

export const instant = false;

export default async function FamilyExtensionsPage({ params }: { params: Promise<{ familySlug: string }> }) {
  const { familySlug } = await params;
  return <ExtensionsPanel familyId={familySlug} />;
}
