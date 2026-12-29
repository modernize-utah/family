import { messagePreview } from "@/lib/message-attachments";
import { mealRequestSummary } from "@/lib/meal-rules";
import type { ChatMessage } from "@/server/chat/types";
import { getConversationForUser, getMessageForUser } from "@/server/db/chat-records";
import type { MealSuggestionRequest } from "@/server/meals/types";
import { pushToPeople, schedulePush } from "@/server/push/dispatch";

type TurnRef = { id: string; slug: string; title: string };

export function pushChatMessage(senderUserId: string, message: ChatMessage): void {
  schedulePush(async () => {
    const conversation = await getConversationForUser(senderUserId, message.conversationId);
    if (!conversation) {
      return;
    }
    const recipients = conversation.memberPersonIds.filter((personId) => personId !== message.senderPersonId);
    await pushToPeople(recipients, async ({ userId }) => {
      // Read as the recipient so visibility and names match their own inbox.
      const view = await getConversationForUser(userId, message.conversationId);
      if (!view) {
        return null;
      }
      const seen = view.lastMessage?.id === message.id ? view.lastMessage : await getMessageForUser(userId, message.id);
      if (!seen) {
        return null;
      }
      return {
        title: view.kind === "dm" ? seen.senderName : `${seen.senderName} in ${view.title}`,
        body: messagePreview(seen),
        url: `/messages/${encodeURIComponent(message.conversationId)}`,
        tag: `conversation:${message.conversationId}`,
        skipWhenOpen: true,
      };
    });
  });
}

export function pushReadyAlert(input: {
  turn: TurnRef;
  recipientIds: string[];
  assigneePersonId: string;
  assigneeName: string;
  taskId: string | null;
  taskTitle: string | null;
}): void {
  if (input.recipientIds.length === 0) {
    return;
  }
  schedulePush(() =>
    pushToPeople(input.recipientIds, () => ({
      title: "Ready for check",
      body: `${input.assigneeName} → ${input.taskTitle ?? input.turn.title}`,
      url: `/responsibilities/${encodeURIComponent(input.turn.slug)}`,
      tag: `ready:${input.turn.id}:${input.taskId ?? ""}:${input.assigneePersonId}`,
    })),
  );
}

export function pushReminder(turn: TurnRef, recipientIds: string[]): void {
  schedulePush(() =>
    pushToPeople(recipientIds, () => ({
      title: "Reminder",
      body: turn.title,
      url: `/responsibilities/${encodeURIComponent(turn.slug)}`,
      tag: `reminder:${turn.id}`,
    })),
  );
}

export function pushMealRequest(request: MealSuggestionRequest): void {
  schedulePush(() =>
    pushToPeople([request.requestedOfPersonId], () => ({
      title: "Meal request",
      body: mealRequestSummary(request),
      url: `/meals?request=${encodeURIComponent(request.id)}`,
      tag: `meal-request:${request.id}`,
    })),
  );
}
