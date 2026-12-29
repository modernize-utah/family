import type { Person } from "@/server/profile/types";
import { householdName } from "@/lib/person-name";
import { findPersonRowInScope } from "@/server/db/current-person";
import { createId, withScope } from "@/server/db/scoped";
import { attachmentsByMessage, attachToMessage } from "@/server/db/message-attachment-records";
import type { MessageAttachment } from "@/lib/message-attachments";
import { asIso, asString, asStringOrNull } from "@/server/db/map";
import { mapPerson } from "@/server/db/profile-records";
import { listAcceptedExtendedPersonIds } from "@/server/db/connection-records";
import type { ChatMessage, ConversationDetail, ConversationKind, ConversationSummary } from "@/server/chat/types";

function memberKeyFor(personIds: string[]): string {
  return [...new Set(personIds)].sort().join(":");
}

function asKind(value: unknown): ConversationKind {
  if (value === "dm" || value === "group") {
    return value;
  }
  return "family_group";
}

function personLabel(person: Person | null | undefined, householdIds: Set<string>): string {
  if (person && householdIds.has(person.id)) {
    return householdName(person);
  }
  return person?.displayName || person?.givenName || "Family member";
}

async function currentPerson(db: { person: { findFirst: (args?: object) => Promise<Record<string, unknown> | null> } }, userId: string) {
  const person = await findPersonRowInScope(db, userId);
  return person ? mapPerson(person) : null;
}

async function defaultFamilyScope(
  db: {
    familyMembership: { findMany: (args?: object) => Promise<Record<string, unknown>[]> };
  },
  personId: string,
): Promise<{ familyId: string; memberIds: Set<string> } | null> {
  const memberships = await db.familyMembership.findMany({ where: { personId } });
  const selected =
    memberships.find((membership) => membership.isDefault === true) ??
    [...memberships].sort((a, b) => {
      const left = a.createdAt instanceof Date ? a.createdAt.toISOString() : asString(a.createdAt);
      const right = b.createdAt instanceof Date ? b.createdAt.toISOString() : asString(b.createdAt);
      return left.localeCompare(right);
    })[0];
  if (!selected) {
    return null;
  }
  const familyId = asString(selected.familyId);
  const members = await db.familyMembership.findMany({ where: { familyId } });
  return {
    familyId,
    memberIds: new Set(members.map((member) => asString(member.personId))),
  };
}

async function messageablePersonIds(userId: string, familyId: string, householdIds: Set<string>): Promise<Set<string>> {
  const extended = await listAcceptedExtendedPersonIds(userId, familyId);
  return new Set([...householdIds, ...extended]);
}

function conversationVisible(
  conversation: Record<string, unknown>,
  members: Record<string, unknown>[],
  selfPersonId: string,
  scope: { familyId: string; memberIds: Set<string> },
  messageableIds: Set<string>,
): boolean {
  const kind = asKind(conversation.kind);
  if (kind === "family_group") {
    return asStringOrNull(conversation.familyId) === scope.familyId;
  }
  const others = members.filter((member) => asString(member.personId) !== selfPersonId);
  return others.length > 0 && others.every((member) => messageableIds.has(asString(member.personId)));
}

async function mapMessage(
  db: { person: { findFirst: (args?: object) => Promise<Record<string, unknown> | null> } },
  row: Record<string, unknown>,
  householdIds: Set<string>,
  attachments?: MessageAttachment[],
): Promise<ChatMessage> {
  const sender = await db.person.findFirst({ where: { id: asString(row.senderPersonId) } });
  const person = sender ? mapPerson(sender) : null;
  return {
    id: asString(row.id),
    conversationId: asString(row.conversationId),
    senderPersonId: asString(row.senderPersonId),
    senderName: personLabel(person, householdIds),
    body: asString(row.body),
    createdAt: asIso(row.createdAt) ?? "",
    ...(attachments?.length ? { attachments } : {}),
  };
}

async function summarizeConversation(
  db: {
    conversationMember: { findMany: (args?: object) => Promise<Record<string, unknown>[]> };
    message: { findMany: (args?: object) => Promise<Record<string, unknown>[]> };
    messageAttachment: { findMany: (args?: object) => Promise<Record<string, unknown>[]> };
    family: { findFirst: (args?: object) => Promise<Record<string, unknown> | null> };
    person: { findFirst: (args?: object) => Promise<Record<string, unknown> | null> };
  },
  conversation: Record<string, unknown>,
  selfPersonId: string,
  householdIds: Set<string>,
): Promise<ConversationSummary> {
  const conversationId = asString(conversation.id);
  const members = await db.conversationMember.findMany({ where: { conversationId } });
  const selfMember = members.find((member) => asString(member.personId) === selfPersonId);
  const lastReadAt = selfMember?.lastReadAt instanceof Date ? selfMember.lastReadAt : null;
  const messages = await db.message.findMany({
    where: { conversationId },
    orderBy: { createdAt: "desc" },
  });
  const lastId = messages[0] ? asString(messages[0].id) : null;
  const lastFiles = lastId ? (await attachmentsByMessage(db, { messageId: lastId })).get(lastId) : undefined;
  const last = messages[0] ? await mapMessage(db, messages[0], householdIds, lastFiles) : null;
  const unreadCount = messages.filter((message) => {
    if (asString(message.senderPersonId) === selfPersonId) {
      return false;
    }
    if (!lastReadAt) {
      return true;
    }
    const createdAt = message.createdAt instanceof Date ? message.createdAt : new Date(asString(message.createdAt));
    return createdAt > lastReadAt;
  }).length;

  const kind = asKind(conversation.kind);
  let title = "Conversation";
  let otherPersonId: string | null = null;
  if (kind === "family_group") {
    const family = conversation.familyId
      ? await db.family.findFirst({ where: { id: asString(conversation.familyId) } })
      : null;
    title = family ? `${asString(family.name)} chat` : "Family chat";
  } else {
    const others = members.filter((member) => asString(member.personId) !== selfPersonId);
    otherPersonId = others.length === 1 ? asString(others[0]?.personId) : null;
    const names: string[] = [];
    for (const member of others) {
      const person = await db.person.findFirst({ where: { id: asString(member.personId) } });
      names.push(personLabel(person ? mapPerson(person) : null, householdIds));
    }
    title = names.length > 0 ? names.join(", ") : kind === "group" ? "Group message" : "Direct message";
  }

  return {
    id: conversationId,
    kind,
    familyId: asStringOrNull(conversation.familyId),
    title,
    unreadCount,
    lastMessage: last,
    otherPersonId,
  };
}

export async function ensureFamilyConversation(userId: string, familyId: string, personId: string): Promise<string> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    let conversation = await db.conversation.findFirst({ where: { familyId, kind: "family_group" } });
    if (!conversation) {
      conversation = await db.conversation.create({
        data: {
          id: createId("conv"),
          kind: "family_group",
          familyId,
          updatedAt: new Date(),
        },
      });
    }
    const conversationId = asString(conversation.id);
    const existing = await db.conversationMember.findFirst({ where: { conversationId, personId } });
    if (!existing) {
      await db.conversationMember.create({
        data: {
          id: createId("cmem"),
          conversationId,
          personId,
          familyId,
        },
      });
    }
    return conversationId;
  });
}

export async function addClaimedMemberToFamilyConversation(
  userId: string,
  familyId: string,
  personId: string,
): Promise<void> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    const person = await db.person.findFirst({ where: { id: personId } });
    if (!person?.userId) {
      return;
    }
    let conversation = await db.conversation.findFirst({ where: { familyId, kind: "family_group" } });
    if (!conversation) {
      conversation = await db.conversation.create({
        data: {
          id: createId("conv"),
          kind: "family_group",
          familyId,
          updatedAt: new Date(),
        },
      });
    }
    const conversationId = asString(conversation.id);
    const existing = await db.conversationMember.findFirst({ where: { conversationId, personId } });
    if (!existing) {
      await db.conversationMember.create({
        data: {
          id: createId("cmem"),
          conversationId,
          personId,
          familyId,
        },
      });
    }
  });
}

export async function addClaimedPersonToFamilyConversations(userId: string, personId: string): Promise<void> {
  const memberships = await withScope({ type: "user", userId }, async (db) => {
    return db.familyMembership.findMany({ where: { personId } });
  });
  for (const membership of memberships) {
    await addClaimedMemberToFamilyConversation(userId, asString(membership.familyId), personId);
  }
}

export async function listConversationsForUser(userId: string): Promise<ConversationSummary[]> {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await currentPerson(db, userId);
    if (!person) {
      return [];
    }
    const scope = await defaultFamilyScope(db, person.id);
    if (!scope) {
      return [];
    }
    const messageableIds = await messageablePersonIds(userId, scope.familyId, scope.memberIds);
    const memberships = await db.conversationMember.findMany({ where: { personId: person.id } });
    const summaries: ConversationSummary[] = [];
    for (const membership of memberships) {
      const conversation = await db.conversation.findFirst({ where: { id: asString(membership.conversationId) } });
      if (!conversation) {
        continue;
      }
      const members = await db.conversationMember.findMany({ where: { conversationId: asString(conversation.id) } });
      if (conversationVisible(conversation, members, person.id, scope, messageableIds)) {
        summaries.push(await summarizeConversation(db, conversation, person.id, scope.memberIds));
      }
    }
    return summaries.sort((a, b) => (b.lastMessage?.createdAt ?? "").localeCompare(a.lastMessage?.createdAt ?? ""));
  });
}

export async function getConversationForUser(userId: string, conversationId: string): Promise<ConversationDetail | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await currentPerson(db, userId);
    if (!person) {
      return null;
    }
    const membership = await db.conversationMember.findFirst({
      where: { conversationId, personId: person.id },
    });
    if (!membership) {
      return null;
    }
    const conversation = await db.conversation.findFirst({ where: { id: conversationId } });
    if (!conversation) {
      return null;
    }
    const members = await db.conversationMember.findMany({ where: { conversationId } });
    const scope = await defaultFamilyScope(db, person.id);
    const messageableIds = scope ? await messageablePersonIds(userId, scope.familyId, scope.memberIds) : new Set<string>();
    if (!scope || !conversationVisible(conversation, members, person.id, scope, messageableIds)) {
      return null;
    }
    const summary = await summarizeConversation(db, conversation, person.id, scope.memberIds);
    const memberPersonIds = members.map((member) => asString(member.personId));
    const colored = await db.person.findMany({
      where: { id: { in: memberPersonIds }, profileColor: { not: null } },
      select: { id: true, profileColor: true },
    });
    return {
      ...summary,
      memberPersonIds,
      memberColors: Object.fromEntries(colored.map((row) => [asString(row.id), asString(row.profileColor)])),
    };
  });
}

export async function listMessagesForUser(userId: string, conversationId: string): Promise<ChatMessage[]> {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await currentPerson(db, userId);
    if (!person) {
      return [];
    }
    const membership = await db.conversationMember.findFirst({
      where: { conversationId, personId: person.id },
    });
    if (!membership) {
      return [];
    }
    const conversation = await db.conversation.findFirst({ where: { id: conversationId } });
    const members = await db.conversationMember.findMany({ where: { conversationId } });
    const scope = await defaultFamilyScope(db, person.id);
    const messageableIds = scope ? await messageablePersonIds(userId, scope.familyId, scope.memberIds) : new Set<string>();
    if (!conversation || !scope || !conversationVisible(conversation, members, person.id, scope, messageableIds)) {
      return [];
    }
    const rows = await db.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: "asc" },
    });
    const files = await attachmentsByMessage(db, { conversationId });
    const messages: ChatMessage[] = [];
    for (const row of rows) {
      messages.push(await mapMessage(db, row, scope.memberIds, files.get(asString(row.id))));
    }
    return messages;
  });
}

export async function createMessageForUser(
  userId: string,
  conversationId: string,
  body: string,
  attachmentIds: string[] = [],
): Promise<ChatMessage | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await currentPerson(db, userId);
    if (!person) {
      return null;
    }
    const membership = await db.conversationMember.findFirst({
      where: { conversationId, personId: person.id },
    });
    if (!membership) {
      return null;
    }
    const conversation = await db.conversation.findFirst({ where: { id: conversationId } });
    const members = await db.conversationMember.findMany({ where: { conversationId } });
    const scope = await defaultFamilyScope(db, person.id);
    const messageableIds = scope ? await messageablePersonIds(userId, scope.familyId, scope.memberIds) : new Set<string>();
    if (!conversation || !scope || !conversationVisible(conversation, members, person.id, scope, messageableIds)) {
      return null;
    }
    const created = await db.message.create({
      data: {
        id: createId("msg"),
        conversationId,
        senderPersonId: person.id,
        familyId: conversation ? asStringOrNull(conversation.familyId) : null,
        body,
      },
    });
    const files = attachmentIds.length
      ? await attachToMessage(db, attachmentIds, { personId: person.id, conversationId, messageId: asString(created.id) })
      : undefined;
    await db.conversation.updateMany({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });
    await db.conversationMember.updateMany({
      where: { conversationId, personId: person.id },
      data: { lastReadAt: new Date() },
    });
    return mapMessage(db, created, scope.memberIds, files);
  });
}

/** One message as this user sees it. Callers check conversation visibility first. */
export async function getMessageForUser(userId: string, messageId: string): Promise<ChatMessage | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await currentPerson(db, userId);
    const scope = person ? await defaultFamilyScope(db, person.id) : null;
    const row = scope ? await db.message.findFirst({ where: { id: messageId } }) : null;
    if (!row || !scope) {
      return null;
    }
    const files = await attachmentsByMessage(db, { messageId });
    return mapMessage(db, row, scope.memberIds, files.get(messageId));
  });
}

export async function markConversationRead(userId: string, conversationId: string): Promise<void> {
  await withScope({ type: "user", userId }, async (db) => {
    const person = await currentPerson(db, userId);
    if (!person) {
      return;
    }
    const conversation = await db.conversation.findFirst({ where: { id: conversationId } });
    const members = await db.conversationMember.findMany({ where: { conversationId } });
    const scope = await defaultFamilyScope(db, person.id);
    const messageableIds = scope ? await messageablePersonIds(userId, scope.familyId, scope.memberIds) : new Set<string>();
    if (!conversation || !scope || !conversationVisible(conversation, members, person.id, scope, messageableIds)) {
      return;
    }
    await db.conversationMember.updateMany({
      where: { conversationId, personId: person.id },
      data: { lastReadAt: new Date() },
    });
  });
}

export async function findOrCreateThread(userId: string, personIds: string[]): Promise<ConversationDetail | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const self = await currentPerson(db, userId);
    if (!self) {
      return null;
    }
    const others = [...new Set(personIds.map((personId) => personId.trim()).filter(Boolean))].filter(
      (personId) => personId !== self.id,
    );
    if (others.length === 0) {
      return null;
    }
    const scope = await defaultFamilyScope(db, self.id);
    if (!scope) {
      return null;
    }
    const messageableIds = await messageablePersonIds(userId, scope.familyId, scope.memberIds);
    for (const personId of others) {
      const person = await db.person.findFirst({ where: { id: personId } });
      if (!person || !person.userId || !messageableIds.has(personId)) {
        return null;
      }
    }
    const memberPersonIds = [self.id, ...others];
    const dmKey = memberKeyFor(memberPersonIds);
    let conversation = await db.conversation.findFirst({ where: { dmKey } });
    if (!conversation) {
      conversation = await db.conversation.create({
        data: {
          id: createId("conv"),
          kind: others.length === 1 ? "dm" : "group",
          familyId: null,
          dmKey,
          updatedAt: new Date(),
        },
      });
      const conversationId = asString(conversation.id);
      for (const personId of memberPersonIds) {
        await db.conversationMember.create({
          data: {
            id: createId("cmem"),
            conversationId,
            personId,
            familyId: null,
          },
        });
      }
    }
    const summary = await summarizeConversation(db, conversation, self.id, scope.memberIds);
    const members = await db.conversationMember.findMany({
      where: { conversationId: asString(conversation.id) },
    });
    return {
      ...summary,
      memberPersonIds: members.map((member) => asString(member.personId)),
    };
  });
}

export async function findOrCreateDm(userId: string, otherPersonId: string): Promise<ConversationDetail | null> {
  return findOrCreateThread(userId, [otherPersonId]);
}

export async function unreadCountForUser(userId: string): Promise<number> {
  const conversations = await listConversationsForUser(userId);
  return conversations.reduce((total, conversation) => total + conversation.unreadCount, 0);
}
