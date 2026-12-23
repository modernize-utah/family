"use client";

import { ConversationThread } from "@/components/conversation-thread";
import { useFamilyConversation } from "@/hooks/use-chat";

export function FamilyChat({ familyId }: { familyId: string }) {
  const conversation = useFamilyConversation(familyId);

  if (conversation.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading family chat…</p>;
  }
  if (conversation.isError || !conversation.data) {
    return <p className="text-sm text-destructive">Family chat could not be loaded.</p>;
  }

  return <ConversationThread conversationId={conversation.data.id} />;
}
