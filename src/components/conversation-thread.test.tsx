/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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

const mockSend = jest.fn();

jest.mock("../hooks/use-chat", () => ({
  useConversation: () => ({ data: mockConversation }),
  useConversationMessages: () => ({ data: mockMessages }),
  useSendMessage: () => ({ mutateAsync: mockSend }),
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

  describe("attachments", () => {
    const file = { id: "matt_1", filename: "form.pdf", mediaType: "application/pdf", size: 10, url: "/api/v1/messages/attachments/matt_1" };
    const attach = (name = "form.pdf") =>
      fireEvent.change(screen.getByLabelText("Choose files to attach"), { target: { files: [new File(["%PDF-"], name)] } });

    beforeEach(() => {
      mockSend.mockReset().mockResolvedValue({});
      URL.createObjectURL = () => "blob:preview";
      URL.revokeObjectURL = jest.fn();
      global.fetch = jest.fn(async (_path: string, init?: RequestInit) =>
        init?.method === "DELETE" ? { ok: true, status: 204 } : { ok: true, status: 201, json: async () => ({ attachment: file }) },
      ) as unknown as typeof fetch;
    });

    it("sends an attached file without text", async () => {
      render(<ConversationThread conversationId="conv_1" />);
      attach();
      await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeEnabled());
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
      expect(mockSend).toHaveBeenCalledWith({ body: "", attachmentIds: ["matt_1"] });
      await waitFor(() => expect(screen.queryByRole("list", { name: "Attachments" })).toBeNull());
    });

    it("keeps the draft when sending fails", async () => {
      mockSend.mockRejectedValue(new Error("offline"));
      render(<ConversationThread conversationId="conv_1" />);
      fireEvent.change(screen.getByLabelText("Message"), { target: { value: "See this" } });
      attach();
      await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeEnabled());
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeEnabled());
      expect(screen.getByLabelText("Message")).toHaveValue("See this");
      expect(screen.getByText("form.pdf")).toBeInTheDocument();
    });

    it("previews a pasted image and removes it", async () => {
      render(<ConversationThread conversationId="conv_1" />);
      const clipboardData = { files: [new File(["x"], "image.png", { type: "image/png" })], items: [], getData: () => "" };
      expect(fireEvent.paste(document.body, { clipboardData })).toBe(false);
      expect(screen.getByRole("img", { name: "image.png" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Remove image.png" }));
      expect(screen.queryByRole("list", { name: "Attachments" })).toBeNull();
    });

    it("drops the draft when switching conversations and rejects unsupported files", () => {
      const { rerender } = render(<ConversationThread conversationId="conv_1" />);
      attach("run.exe");
      expect(screen.getByRole("alert")).toHaveTextContent("isn't supported");
      attach();
      rerender(<ConversationThread conversationId="conv_2" />);
      expect(screen.queryByRole("list", { name: "Attachments" })).toBeNull();
    });

    it("shows sent attachments", () => {
      mockMessages.push({
        ...mockMessages[0]!,
        id: "msg_files",
        body: "",
        attachments: [file, { id: "matt_2", filename: "dog.jpg", mediaType: "image/jpeg", size: 5, url: "/api/v1/messages/attachments/matt_2", width: 400, height: 300 }],
      });
      try {
        render(<ConversationThread conversationId="conv_1" />);
        expect(screen.getByRole("link", { name: /form.pdf/ })).toHaveAttribute("href", file.url);
        expect(screen.getByRole("img", { name: "dog.jpg" })).toHaveAttribute("src", "/api/v1/messages/attachments/matt_2");
      } finally {
        mockMessages.pop();
      }
    });
  });
});
