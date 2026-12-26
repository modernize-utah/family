import { DefaultFamilyGuard } from "@/components/default-family-guard";
import { FamilyShell } from "@/components/family-shell";

export const instant = false;

export default async function FamilySlugLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ familySlug: string }>;
}) {
  const { familySlug } = await params;
  return (
    <DefaultFamilyGuard familySlug={familySlug}>
      <FamilyShell familySlug={familySlug}>{children}</FamilyShell>
    </DefaultFamilyGuard>
  );
}
