import { IdentityForm } from "@/components/identity-form";

export const instant = false;

export default async function FamilyIdentityPage({ params }: { params: Promise<{ familyId: string }> }) {
  const { familyId } = await params;
  return <IdentityForm familyId={familyId} />;
}
