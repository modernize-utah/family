import type { Actor } from "@/server/auth/actor";
import { createChatService } from "@/server/chat/chat-service";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";
import {
  createMessageForUser,
  findOrCreateDm,
  getConversationForUser,
  listConversationsForUser,
  listMessagesForUser,
} from "@/server/db/chat-records";

jest.mock("../db/chat-records", () => ({
  createMessageForUser: jest.fn(),
  ensureFamilyConversation: jest.fn(),
  findOrCreateDm: jest.fn(),
  getConversationForUser: jest.fn(),
  listConversationsForUser: jest.fn(),
  listMessagesForUser: jest.fn(),
  markConversationRead: jest.fn(),
  unreadCountForUser: jest.fn(),
}));

jest.mock("../db/family-records", () => ({
  findFamilyForUser: jest.fn(),
  getDefaultFamilyForUser: jest.fn(),
  getMembershipForUser: jest.fn(),
}));

jest.mock("../db/profile-records", () => ({
  findPersonForUser: jest.fn(),
}));

const actor: Actor = { tenantId: "tenant_1", userId: "user_1", method: "session" };

describe("chat service", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("requires a signed-in user", async () => {
    const chat = createChatService();
    await expect(chat.list({ tenantId: "tenant_1", userId: null, method: "api-key" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });

  it("rejects an empty message", async () => {
    const chat = createChatService();
    await expect(chat.send(actor, "conv_1", "   ")).rejects.toBeInstanceOf(ValidationError);
  });

  it("hides a conversation the user does not belong to", async () => {
    jest.mocked(getConversationForUser).mockResolvedValue(null);
    const chat = createChatService();
    await expect(chat.listMessages(actor, "conv_hidden")).rejects.toBeInstanceOf(NotFoundError);
    expect(listMessagesForUser).not.toHaveBeenCalled();
  });

  it("sends a message in a conversation the user belongs to", async () => {
    jest.mocked(createMessageForUser).mockResolvedValue({
      id: "msg_1",
      conversationId: "conv_1",
      senderPersonId: "person_1",
      senderName: "Ada",
      body: "Hello",
      createdAt: "2026-12-23T00:00:00.000Z",
    });
    const chat = createChatService();
    await expect(chat.send(actor, "conv_1", " Hello ")).resolves.toMatchObject({ body: "Hello" });
    expect(createMessageForUser).toHaveBeenCalledWith("user_1", "conv_1", "Hello");
  });

  it("opens a direct message with a shared family member", async () => {
    jest.mocked(findOrCreateDm).mockResolvedValue({
      id: "conv_dm",
      kind: "dm",
      familyId: null,
      title: "Byron",
      unreadCount: 0,
      lastMessage: null,
      otherPersonId: "person_2",
      memberPersonIds: ["person_1", "person_2"],
    });
    const chat = createChatService();
    await expect(chat.openDm(actor, "person_2")).resolves.toMatchObject({ id: "conv_dm" });
  });

  it("lists conversations for the signed-in user", async () => {
    jest.mocked(listConversationsForUser).mockResolvedValue([]);
    const chat = createChatService();
    await expect(chat.list(actor)).resolves.toEqual([]);
  });
});
