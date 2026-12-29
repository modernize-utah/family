/**
 * @jest-environment jsdom
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import AgentPanel from "./agent-panel";

const sendMessage = jest.fn();
jest.mock("@ai-sdk/react", () => ({ useChat: () => ({ messages: [], status: "ready", sendMessage }) }));
jest.mock("ai", () => ({
  DefaultChatTransport: class {},
  generateId: () => "chat1",
  lastAssistantMessageIsCompleteWithApprovalResponses: () => false,
}));

const status = {
  available: true,
  child: false,
  personId: "p1",
  defaultModelId: "m1",
  writeTools: [],
  models: [{ id: "m1", provider: "anthropic" as const, displayName: "Claude", description: "", isDefault: true, readsImages: true, readsDocuments: true }],
};

let settle: ((ok: boolean) => void) | undefined;
async function finishUpload(ok = true) {
  await waitFor(() => expect(settle).toBeDefined());
  await act(async () => settle?.(ok));
}
let calls: string[];

beforeEach(() => {
  calls = [];
  settle = undefined;
  URL.createObjectURL = () => "blob:preview";
  URL.revokeObjectURL = jest.fn();
  global.fetch = jest.fn(async (path: string, init?: RequestInit) => {
    calls.push(`${init?.method} ${path}`);
    if (init?.method === "DELETE") return { ok: true, status: 204 };
    const ok = await new Promise<boolean>((resolve) => (settle = resolve));
    const attachment = { id: "a1", filename: "image.png", mediaType: "image/jpeg", size: 10, url: "/api/agent/attachments/a1" };
    return { ok, status: ok ? 200 : 400, json: async () => (ok ? { attachment } : { error: "Nope" }) };
  }) as unknown as typeof fetch;
});

function setup(open = true) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <input aria-label="Elsewhere" />
      <AgentPanel status={status} open={open} onClose={() => {}} familyId={null} familyName="" page="/home" />
    </QueryClientProvider>,
  );
  return screen.getByLabelText("Message the assistant");
}

const paste = (target: Element, text = "") =>
  fireEvent.paste(target, {
    clipboardData: { files: [new File(["x"], "image.png", { type: "image/png" })], items: [], getData: (type: string) => (type === "text/plain" ? text : "") },
  });

it("shows a pasted image above the text and removes it", async () => {
  const composer = setup();
  expect(paste(composer)).toBe(false);
  const preview = screen.getByRole("img", { name: "image.png" });
  expect(preview).toHaveAttribute("src", "blob:preview");
  expect(preview.compareDocumentPosition(composer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  await finishUpload();
  expect(screen.getByRole("button", { name: "Send" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Remove image.png" }));
  expect(screen.queryByRole("list", { name: "Attachments" })).toBeNull();
  expect(calls).toContain("DELETE /api/agent/attachments/a1");
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview");
  expect(composer).toHaveFocus();
});

it("sends the pasted image with the message", async () => {
  const composer = setup();
  paste(composer);
  fireEvent.change(composer, { target: { value: "What is this?" } });
  await finishUpload();
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(sendMessage).toHaveBeenCalledWith({
    text: "What is this?",
    files: [{ type: "file", mediaType: "image/jpeg", filename: "image.png", url: "/api/agent/attachments/a1" }],
  });
  expect(screen.queryByRole("img")).toBeNull();
  expect(calls).not.toContain("DELETE /api/agent/attachments/a1");
});

it("discards an upload removed before it finished", async () => {
  paste(setup());
  fireEvent.click(screen.getByRole("button", { name: "Remove image.png" }));
  await finishUpload();
  await waitFor(() => expect(calls).toContain("DELETE /api/agent/attachments/a1"));
  expect(screen.queryByRole("img")).toBeNull();
});

it("reports a failed upload", async () => {
  paste(setup());
  await finishUpload(false);
  expect(await screen.findByRole("alert")).toHaveTextContent("image.png: Nope");
  expect(screen.queryByRole("img")).toBeNull();
});

it("only takes pastes meant for the assistant", () => {
  const composer = setup();
  expect(paste(composer, "some text")).toBe(true);
  const elsewhere = screen.getByLabelText("Elsewhere");
  elsewhere.focus();
  expect(paste(elsewhere)).toBe(true);
  elsewhere.blur();
  expect(paste(document.body)).toBe(true);
  fireEvent.pointerDown(screen.getByRole("log"));
  expect(paste(document.body)).toBe(false);
  expect(composer).toHaveFocus();
});

it("ignores pastes while closed", () => {
  setup(false);
  expect(paste(document.body)).toBe(true);
});
