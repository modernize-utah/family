import { FamilyChat } from "@/components/family-chat";

export const instant = false;

export default async function FamilyChatPage({ params }: { params: Promise<{ familyId: string }> }) {
  const { familyId } = await params;
  return <FamilyChat familyId={familyId} />;
}
