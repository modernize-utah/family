import { createId, withScope } from "@/server/db/scoped";
import { asIso, asString, asStringOrNull } from "@/server/db/map";
import { mapPerson } from "@/server/db/profile-records";
import type { ChatMessage, ConversationDetail, ConversationKind, ConversationSummary } from "@/server/chat/types";

function dmKeyFor(personA: string, personB: string): string {
  return [personA, personB].sort().join(":");
}

function asKind(value: unknown): ConversationKind {
  return value === "dm" ? "dm" : "family_group";
}

async function currentPerson(db: { person: { findFirst: (args?: object) => Promise<Record<string, unknown> | null> } }, userId: string) {
  const person = await db.person.findFirst({ where: { userId } });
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

function conversationInDefaultFamily(
  conversation: Record<string, unknown>,
  members: Record<string, unknown>[],
  selfPersonId: string,
  scope: { familyId: string; memberIds: Set<string> },
): boolean {
  const kind = asKind(conversation.kind);
  if (kind === "family_group") {
    return asStringOrNull(conversation.familyId) === scope.familyId;
  }
  const other = members.find((member) => asString(member.personId) !== selfPersonId);
  return Boolean(other && scope.memberIds.has(asString(other.personId)));
}

async function mapMessage(
  db: { person: { findFirst: (args?: object) => Promise<Record<string, unknown> | null> } },
  row: Record<string, unknown>,
): Promise<ChatMessage> {
  const sender = await db.person.findFirst({ where: { id: asString(row.senderPersonId) } });
  const person = sender ? mapPerson(sender) : null;
  return {
    id: asString(row.id),
    conversationId: asString(row.conversationId),
    senderPersonId: asString(row.senderPersonId),
    senderName: person?.displayName || person?.givenName || "Family member",
    body: asString(row.body),
    createdAt: asIso(row.createdAt) ?? "",
  };
}

async function summarizeConversation(
  db: {
    conversationMember: { findMany: (args?: object) => Promise<Record<string, unknown>[]> };
    message: { findMany: (args?: object) => Promise<Record<string, unknown>[]> };
    family: { findFirst: (args?: object) => Promise<Record<string, unknown> | null> };
    person: { findFirst: (args?: object) => Promise<Record<string, unknown> | null> };
  },
  conversation: Record<string, unknown>,
  selfPersonId: string,
): Promise<ConversationSummary> {
  const conversationId = asString(conversation.id);
  const members = await db.conversationMember.findMany({ where: { conversationId } });
  const selfMember = members.find((member) => asString(member.personId) === selfPersonId);
  const lastReadAt = selfMember?.lastReadAt instanceof Date ? selfMember.lastReadAt : null;
  const messages = await db.message.findMany({
    where: { conversationId },
    orderBy: { createdAt: "desc" },
  });
  const last = messages[0] ? await mapMessage(db, messages[0]) : null;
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
    const other = members.find((member) => asString(member.personId) !== selfPersonId);
    otherPersonId = other ? asString(other.personId) : null;
    const person = otherPersonId ? await db.person.findFirst({ where: { id: otherPersonId } }) : null;
    title = person ? mapPerson(person).displayName || mapPerson(person).givenName || "Direct message" : "Direct message";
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
    const memberships = await db.conversationMember.findMany({ where: { personId: person.id } });
    const summaries: ConversationSummary[] = [];
    for (const membership of memberships) {
      const conversation = await db.conversation.findFirst({ where: { id: asString(membership.conversationId) } });
      if (!conversation) {
        continue;
      }
      const members = await db.conversationMember.findMany({ where: { conversationId: asString(conversation.id) } });
      if (conversationInDefaultFamily(conversation, members, person.id, scope)) {
        summaries.push(await summarizeConversation(db, conversation, person.id));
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
    if (!scope || !conversationInDefaultFamily(conversation, members, person.id, scope)) {
      return null;
    }
    const summary = await summarizeConversation(db, conversation, person.id);
    return {
      ...summary,
      memberPersonIds: members.map((member) => asString(member.personId)),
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
    if (!conversation || !scope || !conversationInDefaultFamily(conversation, members, person.id, scope)) {
      return [];
    }
    const rows = await db.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: "asc" },
    });
    const messages: ChatMessage[] = [];
    for (const row of rows) {
      messages.push(await mapMessage(db, row));
    }
    return messages;
  });
}

export async function createMessageForUser(
  userId: string,
  conversationId: string,
  body: string,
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
    if (!conversation || !scope || !conversationInDefaultFamily(conversation, members, person.id, scope)) {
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
    await db.conversation.updateMany({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });
    await db.conversationMember.updateMany({
      where: { conversationId, personId: person.id },
      data: { lastReadAt: new Date() },
    });
    return mapMessage(db, created);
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
    if (!conversation || !scope || !conversationInDefaultFamily(conversation, members, person.id, scope)) {
      return;
    }
    await db.conversationMember.updateMany({
      where: { conversationId, personId: person.id },
      data: { lastReadAt: new Date() },
    });
  });
}

export async function findOrCreateDm(userId: string, otherPersonId: string): Promise<ConversationDetail | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const self = await currentPerson(db, userId);
    if (!self || self.id === otherPersonId) {
      return null;
    }
    const other = await db.person.findFirst({ where: { id: otherPersonId } });
    if (!other || !other.userId) {
      return null;
    }
    const scope = await defaultFamilyScope(db, self.id);
    if (!scope || !scope.memberIds.has(otherPersonId)) {
      return null;
    }
    const dmKey = dmKeyFor(self.id, otherPersonId);
    let conversation = await db.conversation.findFirst({ where: { dmKey } });
    if (!conversation) {
      conversation = await db.conversation.create({
        data: {
          id: createId("conv"),
          kind: "dm",
          familyId: null,
          dmKey,
          updatedAt: new Date(),
        },
      });
      const conversationId = asString(conversation.id);
      await db.conversationMember.create({
        data: {
          id: createId("cmem"),
          conversationId,
          personId: self.id,
          familyId: null,
        },
      });
      await db.conversationMember.create({
        data: {
          id: createId("cmem"),
          conversationId,
          personId: otherPersonId,
          familyId: null,
        },
      });
    }
    const summary = await summarizeConversation(db, conversation, self.id);
    return { ...summary, memberPersonIds: [self.id, otherPersonId] };
  });
}

export async function unreadCountForUser(userId: string): Promise<number> {
  const conversations = await listConversationsForUser(userId);
  return conversations.reduce((total, conversation) => total + conversation.unreadCount, 0);
}
