import webpush from "web-push";
import { currentActingContext, runWithActingContext } from "@/server/auth/acting-context";
import type { Actor } from "@/server/auth/actor";
import type { ChatMessage, ConversationDetail } from "@/server/chat/types";
import { getConversationForUser, getMessageForUser } from "@/server/db/chat-records";
import { findPersonForUser } from "@/server/db/profile-records";
import {
  deletePushSubscription,
  deleteUserPushSubscription,
  findActiveSessionId,
  findSessionPushSubscription,
  listActivePushSubscriptions,
  savePushSubscription,
} from "@/server/db/push-records";
import { clip, schedulePush, sendPush } from "@/server/push/dispatch";
import { isAllowedPushEndpoint } from "@/server/push/endpoint";
import { pushChatMessage, pushMealRequest, pushReadyAlert, pushReminder } from "@/server/push/events";
import { registerPushDevice, removePushDevice, sendTestPush } from "@/server/push/service";

const mockPending: Promise<unknown>[] = [];
jest.mock("next/server", () => ({ after: (work: () => Promise<unknown>) => mockPending.push(work()) }));
jest.mock("@vercel/functions", () => ({ metric: jest.fn() }));
jest.mock("web-push", () => ({ __esModule: true, default: { sendNotification: jest.fn() } }));
jest.mock("../db/chat-records", () => ({ getConversationForUser: jest.fn(), getMessageForUser: jest.fn() }));
jest.mock("../db/profile-records", () => ({ findPersonForUser: jest.fn() }));
jest.mock("../db/push-records", () => ({
  deletePushSubscription: jest.fn(async () => undefined),
  deleteUserPushSubscription: jest.fn(),
  findActiveSessionId: jest.fn(),
  findSessionPushSubscription: jest.fn(),
  listActivePushSubscriptions: jest.fn(),
  savePushSubscription: jest.fn(),
}));

const endpoint = "https://fcm.googleapis.com/fcm/send/abc";
const device = (name: string) => ({
  id: `push_${name}`,
  personId: `person_${name}`,
  userId: `user_${name}`,
  sessionId: `session_${name}`,
  endpoint: `${endpoint}/${name}`,
  p256dh: "p",
  auth: "a",
});
const keys = {
  p256dh: Buffer.alloc(65, 4).toString("base64url"),
  auth: Buffer.alloc(16, 1).toString("base64url"),
};
const actor: Actor = { tenantId: "t", userId: "user_ada", signedInUserId: "user_ada", method: "session" };
const proxied: Actor = { ...actor, userId: "user_ben", actingPersonId: "person_ben", actingUserId: "user_ben" };

const sent = () =>
  jest.mocked(webpush.sendNotification).mock.calls.map(([target, payload]) => ({
    to: target.endpoint.split("/").pop(),
    ...JSON.parse(String(payload)),
  }));
const flush = () => Promise.all(mockPending.splice(0));

beforeEach(() => {
  jest.clearAllMocks();
  process.env.VAPID_PUBLIC_KEY = "public";
  process.env.VAPID_PRIVATE_KEY = "private";
  process.env.VAPID_SUBJECT = "https://familyis.life";
  jest.mocked(webpush.sendNotification).mockResolvedValue({ statusCode: 201, body: "", headers: {} });
  jest
    .mocked(listActivePushSubscriptions)
    .mockImplementation(async (ids) => ids.map((id) => device(id.replace("person_", ""))));
});

describe("push endpoints", () => {
  it.each([endpoint, "https://web.push.apple.com/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-by3p.notify.windows.com/w/?token=x"])(
    "accepts %s",
    (url) => expect(isAllowedPushEndpoint(url)).toBe(true),
  );
  it.each([
    "http://fcm.googleapis.com/x",
    "https://127.0.0.1/x",
    "https://fcm.googleapis.com.evil.test/x",
    "https://evilpush.apple.com/x",
    "https://fcm.googleapis.com:8443/x",
    "https://user@fcm.googleapis.com/x",
    "not a url",
  ])("rejects %s", (url) => expect(isAllowedPushEndpoint(url)).toBe(false));
});

describe("push dispatch", () => {
  const note = { title: "Hi", body: "There", url: "/home", tag: "t" };

  it("does nothing when unconfigured", () => {
    delete process.env.VAPID_PRIVATE_KEY;
    const work = jest.fn();
    schedulePush(work);
    expect(work).not.toHaveBeenCalled();
  });

  it("runs outside the sender's acting context and swallows failures", async () => {
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
    let seen: unknown = "unset";
    runWithActingContext(proxied, () =>
      schedulePush(async () => {
        seen = currentActingContext();
        throw new Error("boom");
      }),
    );
    await expect(flush()).resolves.toBeDefined();
    expect(seen).toBeNull();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("removes subscriptions the push service reports as gone", async () => {
    jest.mocked(webpush.sendNotification).mockRejectedValueOnce({ statusCode: 410 });
    await expect(sendPush(device("ada"), note)).resolves.toBe(false);
    expect(deletePushSubscription).toHaveBeenCalledWith("push_ada");
  });

  it("keeps subscriptions after other failures", async () => {
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.mocked(webpush.sendNotification).mockRejectedValueOnce({ statusCode: 500 });
    await sendPush(device("ada"), note);
    expect(deletePushSubscription).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("shortens long previews", () => {
    expect(clip("a".repeat(300), 10)).toBe(`${"a".repeat(9)}…`);
  });
});

describe("push events", () => {
  const message: ChatMessage = {
    id: "msg_1",
    conversationId: "conv_1",
    senderPersonId: "person_ada",
    senderName: "Mom",
    body: "Dinner",
    createdAt: "2026-12-29T00:00:00.000Z",
  };
  const conversation: ConversationDetail = {
    id: "conv_1",
    kind: "group",
    familyId: null,
    title: "Ben, Cara",
    unreadCount: 0,
    lastMessage: message,
    otherPersonId: null,
    memberPersonIds: ["person_ada", "person_ben", "person_cara"],
  };

  it("notifies other members as they see the conversation", async () => {
    jest.mocked(getConversationForUser).mockImplementation(async (userId) => {
      if (userId === "user_ada") return conversation;
      if (userId === "user_ben") return { ...conversation, title: "Ada, Cara", lastMessage: { ...message, id: "msg_2" } };
      return null;
    });
    jest.mocked(getMessageForUser).mockResolvedValue({ ...message, senderName: "Ada" });
    pushChatMessage("user_ada", message);
    await flush();
    expect(sent()).toEqual([
      { to: "ben", title: "Ada in Ada, Cara", body: "Dinner", url: "/messages/conv_1", tag: "conversation:conv_1", skipWhenOpen: true },
    ]);
  });

  it("links alerts and requests to their pages", async () => {
    const turn = { id: "turn_1", slug: "chores", title: "Chores" };
    pushReadyAlert({ turn, recipientIds: ["person_ada"], assigneePersonId: "person_ben", assigneeName: "Ben", taskId: "t1", taskTitle: "Tub" });
    pushReminder(turn, ["person_ben"]);
    pushMealRequest({
      id: "req_1",
      familyId: "f",
      requestedByPersonId: "person_ada",
      requestedByName: "Ada",
      requestedOfPersonId: "person_ben",
      requestedOfName: "Ben",
      date: null,
      note: "",
      status: "open",
      mealId: null,
      createdAt: "",
    });
    await flush();
    expect(sent()).toEqual([
      expect.objectContaining({ to: "ada", body: "Ben → Tub", url: "/responsibilities/chores" }),
      expect.objectContaining({ to: "ben", body: "Chores", url: "/responsibilities/chores" }),
      expect.objectContaining({ to: "ben", body: "Ada asked you for a dinner suggestion", url: "/meals?request=req_1" }),
    ]);
  });
});

describe("push devices", () => {
  beforeEach(() => {
    jest.mocked(findActiveSessionId).mockResolvedValue("session_ada");
    jest.mocked(findPersonForUser).mockResolvedValue({ id: "person_ada" } as never);
  });

  it("binds the device to the signed-in user and session while switched", async () => {
    await registerPushDevice(proxied, "token", { endpoint, keys });
    expect(findActiveSessionId).toHaveBeenCalledWith("token", "user_ada");
    expect(savePushSubscription).toHaveBeenCalledWith({ personId: "person_ada", userId: "user_ada", sessionId: "session_ada", endpoint, ...keys });
    await removePushDevice(proxied, { endpoint });
    expect(deleteUserPushSubscription).toHaveBeenCalledWith("user_ada", endpoint);
  });

  it("rejects API keys, missing sessions, and bad input", async () => {
    await expect(registerPushDevice({ ...actor, method: "api-key" }, "token", { endpoint, keys })).rejects.toThrow();
    await expect(registerPushDevice(actor, null, { endpoint, keys })).rejects.toThrow();
    await expect(registerPushDevice(actor, "token", { endpoint: "https://example.com", keys })).rejects.toThrow();
    await expect(registerPushDevice(actor, "token", { endpoint, keys: { ...keys, auth: "abc" } })).rejects.toThrow();
    expect(savePushSubscription).not.toHaveBeenCalled();
  });

  it("sends a test only to this session's device", async () => {
    jest.mocked(findSessionPushSubscription).mockResolvedValueOnce(null).mockResolvedValueOnce(device("ada"));
    await expect(sendTestPush(actor, "token", { endpoint })).rejects.toThrow();
    await expect(sendTestPush(actor, "token", { endpoint })).resolves.toBe(true);
    expect(findSessionPushSubscription).toHaveBeenCalledWith("session_ada", endpoint);
  });
});
