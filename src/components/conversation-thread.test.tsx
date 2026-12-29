/**
 * @jest-environment jsdom
 */
import { render } from "@testing-library/react";
import type { ChatMessage, ConversationDetail } from "@/server/chat/types";
import { ConversationThread } from "./conversation-thread";

const mockConversation: ConversationDetail = {
  id: "conv_1",
  kind: "family_group",
  familyId: "family_1",
  title: "Lovelace chat",
  unreadCount: 0,
  lastMessage: null,
  otherPersonId: null,
  memberPersonIds: ["person_ada", "person_byron", "person_ann"],
  memberColors: { person_ada: "#2563eb", person_byron: "#15803d" },
  memberImages: { person_ada: "https://example.com/ada.jpg" },
};

const mockMessages: ChatMessage[] = [
  ["person_ada", "Ada Lovelace"],
  ["person_byron", "Byron"],
  ["person_ann", "Ann King"],
].map(([senderPersonId, senderName], index) => ({
  id: `msg_${index}`,
  conversationId: "conv_1",
  senderPersonId: senderPersonId!,
  senderName: senderName!,
  body: "Hello",
  createdAt: "2026-12-29T20:00:00.000Z",
}));

jest.mock("../hooks/use-me", () => ({
  useMe: () => ({ data: { person: { id: "person_ada" } } }),
}));

jest.mock("../hooks/use-chat", () => ({
  useConversation: () => ({ data: mockConversation }),
  useConversationMessages: () => ({ data: mockMessages }),
  useSendMessage: () => ({ mutateAsync: jest.fn() }),
  useMarkConversationRead: () => ({ mutate: jest.fn() }),
}));

describe("ConversationThread", () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = jest.fn();
  });

  it("shows each sender's avatar with their photo and profile color", () => {
    const { container } = render(<ConversationThread conversationId="conv_1" />);
    const [ada, byron, ann] = Array.from(container.querySelectorAll<HTMLElement>('[data-slot="avatar"]'));

    expect(ada!.querySelector("img")).toHaveAttribute("src", "https://example.com/ada.jpg");
    expect(ada).toHaveStyle({ border: "4px solid #2563eb" });

    expect(byron).toHaveTextContent(/^B$/);
    expect(byron).toHaveStyle({ border: "4px solid #15803d", backgroundColor: "#15803d" });

    expect(ann).toHaveTextContent(/^AK$/);
    expect(ann!.style.border).toBe("");
  });
});
