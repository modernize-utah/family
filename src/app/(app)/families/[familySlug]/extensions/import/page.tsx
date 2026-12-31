import { ImportPanel } from "@/components/contacts/import-panel";

export const instant = false;

export default async function ContactImportPage({ params }: { params: Promise<{ familySlug: string }> }) {
  const { familySlug } = await params;
  return <ImportPanel familyId={familySlug} section="extensions" />;
}
