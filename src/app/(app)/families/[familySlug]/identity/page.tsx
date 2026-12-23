import { IdentityForm } from "@/components/identity-form";

export const instant = false;

export default async function FamilyIdentityPage({ params }: { params: Promise<{ familySlug: string }> }) {
  const { familySlug } = await params;
  return <IdentityForm familyId={familySlug} />;
}
