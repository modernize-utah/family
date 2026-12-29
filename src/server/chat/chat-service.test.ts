import type { Actor } from "@/server/auth/actor";
import { createChatService } from "@/server/chat/chat-service";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";
import {
  createMessageForUser,
  findOrCreateDm,
  findOrCreateThread,
  getConversationForUser,
  listConversationsForUser,
  listMessagesForUser,
} from "@/server/db/chat-records";

import { createMessageAttachment, deletePendingMessageAttachment, findMessageAttachment } from "@/server/db/message-attachment-records";
import { pushChatMessage } from "@/server/push/events";
import type { ConversationDetail } from "@/server/chat/types";

jest.mock("../db/message-attachment-records", () => ({
  createMessageAttachment: jest.fn(),
  deletePendingMessageAttachment: jest.fn(),
  findMessageAttachment: jest.fn(),
}));

jest.mock("../push/events", () => ({ pushChatMessage: jest.fn() }));

jest.mock("../db/chat-records", () => ({
  createMessageForUser: jest.fn(),
  ensureFamilyConversation: jest.fn(),
  findOrCreateDm: jest.fn(),
  findOrCreateThread: jest.fn(),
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
  findCurrentPerson: jest.fn(),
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

  it("adds the member photos the viewer may see to a conversation", async () => {
    jest.mocked(getConversationForUser).mockResolvedValue({
      id: "conv_dm",
      kind: "dm",
      familyId: null,
      title: "Byron",
      unreadCount: 0,
      lastMessage: null,
      otherPersonId: "person_2",
      memberPersonIds: ["person_1", "person_2"],
      memberColors: { person_2: "#2563eb" },
    });
    const visibleImages = jest.fn().mockResolvedValue(new Map([["person_2", "https://example.com/byron.jpg"]]));
    const chat = createChatService({ fields: { visibleImages } });
    await expect(chat.get(actor, "conv_dm")).resolves.toMatchObject({
      memberColors: { person_2: "#2563eb" },
      memberImages: { person_2: "https://example.com/byron.jpg" },
    });
    expect(visibleImages).toHaveBeenCalledWith(actor, ["person_1", "person_2"]);

    visibleImages.mockClear();
    jest.mocked(getConversationForUser).mockResolvedValue(null);
    await expect(chat.get(actor, "conv_hidden")).rejects.toBeInstanceOf(NotFoundError);
    expect(visibleImages).not.toHaveBeenCalled();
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
    expect(pushChatMessage).toHaveBeenCalledWith("user_1", expect.objectContaining({ body: "Hello" }));
  });

  it("sends a message that has only attachments", async () => {
    jest.mocked(createMessageForUser).mockResolvedValue({
      id: "msg_2",
      conversationId: "conv_1",
      senderPersonId: "person_1",
      senderName: "Ada",
      body: "",
      createdAt: "2026-12-23T00:00:00.000Z",
    });
    const chat = createChatService();
    await chat.send(actor, "conv_1", " ", ["a", "b", "a"]);
    expect(createMessageForUser).toHaveBeenCalledWith("user_1", "conv_1", "", ["a", "b"]);
    await expect(chat.send(actor, "conv_1", "Hi", ["1", "2", "3", "4", "5", "6"])).rejects.toBeInstanceOf(ValidationError);
  });

  it("stores valid uploads and reports full storage", async () => {
    const chat = createChatService();
    const saved = { id: "a", filename: "a.txt", mediaType: "text/plain", size: 2, url: "/api/v1/messages/attachments/a" };
    jest.mocked(createMessageAttachment).mockResolvedValueOnce(saved).mockResolvedValueOnce(null);
    await expect(chat.uploadAttachment(actor, new File(["hi"], "a.txt"))).resolves.toEqual(saved);
    await expect(chat.uploadAttachment(actor, new File(["hi"], "a.txt"))).rejects.toThrow("storage is full");
    await expect(chat.uploadAttachment(actor, new File(["MZ"], "a.exe"))).rejects.toBeInstanceOf(ValidationError);
    await expect(chat.uploadAttachment({ tenantId: "t", userId: null, method: "api-key" }, new File(["hi"], "a.txt"))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });

  it("serves sent attachments only while the conversation is visible", async () => {
    const chat = createChatService();
    const file = { conversationId: "conv_1", filename: "a.txt", mediaType: "text/plain", data: Buffer.from("hi") };
    jest.mocked(findMessageAttachment).mockResolvedValue(file);
    jest.mocked(getConversationForUser).mockResolvedValueOnce(null);
    await expect(chat.readAttachment(actor, "a")).rejects.toBeInstanceOf(NotFoundError);
    jest.mocked(getConversationForUser).mockResolvedValueOnce({ id: "conv_1" } as ConversationDetail);
    expect(await (await chat.readAttachment(actor, "a")).text()).toBe("hi");
    jest.mocked(findMessageAttachment).mockResolvedValueOnce({ ...file, conversationId: null });
    expect((await chat.readAttachment(actor, "a")).status).toBe(200);
    jest.mocked(deletePendingMessageAttachment).mockResolvedValueOnce(false);
    await expect(chat.removeAttachment(actor, "a")).rejects.toBeInstanceOf(NotFoundError);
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

  it("opens a thread with several family members", async () => {
    jest.mocked(findOrCreateThread).mockResolvedValue({
      id: "conv_group",
      kind: "group",
      familyId: null,
      title: "Byron, Ada",
      unreadCount: 0,
      lastMessage: null,
      otherPersonId: null,
      memberPersonIds: ["person_1", "person_2", "person_3"],
    });
    const chat = createChatService();
    await expect(chat.openThread(actor, ["person_2", "person_3"])).resolves.toMatchObject({ id: "conv_group" });
    expect(findOrCreateThread).toHaveBeenCalledWith("user_1", ["person_2", "person_3"]);
  });

  it("rejects a thread with no people", async () => {
    const chat = createChatService();
    await expect(chat.openThread(actor, ["  "])).rejects.toBeInstanceOf(ValidationError);
  });

  it("lists conversations for the signed-in user", async () => {
    jest.mocked(listConversationsForUser).mockResolvedValue([]);
    const chat = createChatService();
    await expect(chat.list(actor)).resolves.toEqual([]);
  });
});
