import { ConversationThread } from "@/components/conversation-thread";

export const instant = false;

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ conversationId: string }>;
}) {
  const { conversationId } = await params;
  return <ConversationThread conversationId={conversationId} showBack />;
}
