import type { Actor } from "@/server/auth/actor";
import {
  createMessageForUser,
  ensureFamilyConversation,
  findOrCreateDm,
  findOrCreateThread,
  getConversationForUser,
  listConversationsForUser,
  listMessagesForUser,
  markConversationRead,
  unreadCountForUser,
} from "@/server/db/chat-records";
import { findFamilyForUser, getDefaultFamilyForUser, getMembershipForUser } from "@/server/db/family-records";
import { findCurrentPerson } from "@/server/db/profile-records";
import type { ChatMessage, ConversationDetail, ConversationSummary } from "@/server/chat/types";
import type { createFieldsService } from "@/server/privacy/fields-service";
import { pushChatMessage } from "@/server/push/events";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

function requireUser(actor: Actor): string {
  if (!actor.userId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  return actor.userId;
}

export function createChatService(
  deps: { fields?: Pick<ReturnType<typeof createFieldsService>, "visibleImages"> } = {},
) {
  return {
    async list(actor: Actor): Promise<ConversationSummary[]> {
      return listConversationsForUser(requireUser(actor));
    },

    async unreadCount(actor: Actor): Promise<number> {
      return unreadCountForUser(requireUser(actor));
    },

    async get(actor: Actor, conversationId: string): Promise<ConversationDetail> {
      const conversation = await getConversationForUser(requireUser(actor), conversationId);
      if (!conversation) {
        throw new NotFoundError("Conversation not found");
      }
      if (!deps.fields) {
        return conversation;
      }
      const images = await deps.fields.visibleImages(actor, conversation.memberPersonIds);
      return { ...conversation, memberImages: Object.fromEntries(images) };
    },

    async listMessages(actor: Actor, conversationId: string): Promise<ChatMessage[]> {
      const userId = requireUser(actor);
      const conversation = await getConversationForUser(userId, conversationId);
      if (!conversation) {
        throw new NotFoundError("Conversation not found");
      }
      return listMessagesForUser(userId, conversationId);
    },

    async send(actor: Actor, conversationId: string, body: string): Promise<ChatMessage> {
      const userId = requireUser(actor);
      const text = body.trim();
      if (!text) {
        throw new ValidationError("Message is required");
      }
      if (text.length > 4000) {
        throw new ValidationError("Message must be 4000 characters or fewer");
      }
      const message = await createMessageForUser(userId, conversationId, text);
      if (!message) {
        throw new NotFoundError("Conversation not found");
      }
      pushChatMessage(userId, message);
      return message;
    },

    async markRead(actor: Actor, conversationId: string): Promise<void> {
      const userId = requireUser(actor);
      const conversation = await getConversationForUser(userId, conversationId);
      if (!conversation) {
        throw new NotFoundError("Conversation not found");
      }
      await markConversationRead(userId, conversationId);
    },

    async familyConversation(actor: Actor, familyId: string): Promise<ConversationDetail> {
      const userId = requireUser(actor);
      const family = await findFamilyForUser(userId, familyId);
      const resolvedId = family?.id ?? familyId;
      const membership = await getMembershipForUser(userId, resolvedId);
      if (!membership) {
        throw new NotFoundError("Family not found");
      }
      const defaultFamily = await getDefaultFamilyForUser(userId);
      if (!defaultFamily || defaultFamily.id !== resolvedId) {
        throw new NotFoundError("Family not found");
      }
      const person = await findCurrentPerson(userId);
      if (!person) {
        throw new NotFoundError("Person not found");
      }
      const conversationId = await ensureFamilyConversation(userId, resolvedId, person.id);
      return this.get(actor, conversationId);
    },

    async openDm(actor: Actor, personId: string): Promise<ConversationDetail> {
      const conversation = await findOrCreateDm(requireUser(actor), personId);
      if (!conversation) {
        throw new NotFoundError("That person cannot be messaged");
      }
      return conversation;
    },

    async openThread(actor: Actor, personIds: string[]): Promise<ConversationDetail> {
      const uniqueIds = [...new Set(personIds.map((personId) => personId.trim()).filter(Boolean))];
      if (uniqueIds.length === 0) {
        throw new ValidationError("Choose at least one person");
      }
      const conversation = await findOrCreateThread(requireUser(actor), uniqueIds);
      if (!conversation) {
        throw new NotFoundError("Those people cannot be messaged");
      }
      return conversation;
    },
  };
}

export type ChatService = ReturnType<typeof createChatService>;
