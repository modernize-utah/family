import { FamilyChat } from "@/components/family-chat";

export const instant = false;

export default async function FamilyChatPage({ params }: { params: Promise<{ familySlug: string }> }) {
  const { familySlug } = await params;
  return <FamilyChat familyId={familySlug} />;
}
