import type { MessageAttachment } from "@/lib/message-attachments";

export type ConversationKind = "family_group" | "dm" | "group";

export type ConversationSummary = {
  id: string;
  kind: ConversationKind;
  familyId: string | null;
  title: string;
  unreadCount: number;
  lastMessage: ChatMessage | null;
  otherPersonId: string | null;
};

export type ChatMessage = {
  id: string;
  conversationId: string;
  senderPersonId: string;
  senderName: string;
  /** Empty when the message has only attachments. */
  body: string;
  createdAt: string;
  attachments?: MessageAttachment[];
};

export type ConversationDetail = ConversationSummary & {
  memberPersonIds: string[];
  /** Chosen profile colors, keyed by person ID. */
  memberColors?: Record<string, string>;
  /** Profile photos the viewer may see, keyed by person ID. */
  memberImages?: Record<string, string>;
};
