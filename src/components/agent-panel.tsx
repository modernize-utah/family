"use client";

import { useChat } from "@ai-sdk/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DefaultChatTransport,
  generateId,
  getToolName,
  isToolUIPart,
  lastAssistantMessageIsCompleteWithApprovalResponses,
  type UIMessage,
} from "ai";
import { Check, ChevronDown, History, Loader2, Minus, Paperclip, SquarePen, Trash2, TriangleAlert, X } from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type FormEvent } from "react";
import { AgentApprovalFields } from "@/components/agent-approval-fields";
import { fileParts, PendingAttachments, SentAttachments, sentKinds, useAttachments } from "@/components/agent-attachments";
import { AgentFieldToken, useAgentFields } from "@/components/agent-fields";
import { AgentMarkdown } from "@/components/agent-markdown";
import { AgentWebSources } from "@/components/agent-web-sources";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ATTACHMENT_ACCEPT, attachmentIdFromUrl, modelFitsAttachments, modelForAttachments, pastedFiles, type AttachmentKind } from "@/lib/agent-attachments";
import { isWebTool } from "@/lib/agent-web";
import { collectNames, errorMessage, humanize } from "@/lib/agent-view";
import {
  AGENT_MESSAGE_MAX,
  AI_PROVIDER_LABELS,
  AI_PROVIDERS,
  findFieldTokens,
  unsafeChatMessage,
  type AgentChatRequest,
  type AgentConversationSummary,
  type AgentStatus,
} from "@/lib/ai";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

type Context = Omit<AgentChatRequest, "conversationId" | "message" | "attachmentIds" | "approvals" | "timeZone">;

const messageText = (message: UIMessage) => message.parts.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n");

function createTransport(read: () => Context) {
  return new DefaultChatTransport({
    api: "/api/agent/chat",
    prepareSendMessagesRequest: ({ id, messages }) => {
      const last = messages[messages.length - 1];
      const body: AgentChatRequest = {
        ...read(),
        conversationId: id,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      };
      if (last.role === "user") {
        const text = messageText(last);
        const ids = fileParts(last).flatMap((part) => attachmentIdFromUrl(part.url) ?? []);
        if (text || !ids.length) body.message = text;
        if (ids.length) body.attachmentIds = ids;
      } else {
        body.approvals = last.parts.flatMap((part) =>
          isToolUIPart(part) && part.state === "approval-responded" && !part.approval.isAutomatic
            ? [{ id: part.approval.id, approved: part.approval.approved }]
            : [],
        );
      }
      return { body };
    },
  });
}

type ToolPart = Extract<UIMessage["parts"][number], { toolCallId: string }>;

function ToolActivity({
  part,
  names,
  active,
  child,
  onDecide,
}: {
  part: ToolPart;
  names: Map<string, string>;
  active: boolean;
  child: boolean;
  onDecide: (id: string, approved: boolean) => void;
}) {
  const name = getToolName(part);
  const title = part.title || humanize(name);
  if (part.state === "approval-requested" && active) {
    return (
      <div role="group" aria-label={`Approve: ${title}`} className="flex flex-col gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">
        <p className="font-semibold">{title}?</p>
        <AgentApprovalFields tool={name} input={part.input} names={names} />
        <div className="flex justify-end gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => onDecide(part.approval.id, false)}>
            Cancel
          </Button>
          <Button type="button" size="sm" onClick={() => onDecide(part.approval.id, true)}>
            Approve
          </Button>
        </div>
      </div>
    );
  }
  const output = part.output as { error?: unknown; query?: unknown } | undefined;
  const failure = part.state === "output-error" ? part.errorText : typeof output?.error === "string" ? output.error : null;
  const skipped = part.state === "output-denied" || part.state === "approval-requested" || (part.state === "approval-responded" && !part.approval.approved);
  const done = part.state === "output-available";
  if (name === "load_tools" && (done || failure)) return null;
  const Icon = failure ? TriangleAlert : skipped ? Minus : done ? Check : active ? Loader2 : Minus;
  const web = isWebTool(name);
  // Only a finished lookup shows its query, because that one has been checked.
  const query = web && done && typeof output?.query === "string" ? output.query : "";
  const shown = web && failure ? (child ? "Not available" : failure.split(/(?<=\.)\s/)[0]) : failure;
  const line = (
    <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
      <Icon className={cn("mt-0.5 size-3.5 shrink-0", Icon === Loader2 && "animate-spin")} aria-hidden />
      <span className="min-w-0">
        {title}
        {query ? `: ${query}` : ""}
        {shown ? `: ${shown}` : skipped ? " (cancelled)" : ""}
      </span>
    </p>
  );
  if (!web || !done || failure) return line;
  return (
    <div className="flex flex-col gap-1.5">
      {line}
      <AgentWebSources output={output} linkable={!child} />
    </div>
  );
}

function Conversation({
  id,
  initial,
  visible,
  status,
  modelId,
  switchedTo,
  onKinds,
  familyId,
  familyName,
  page,
}: {
  switchedTo: string | null;
  onKinds: (kinds: string) => void;
  id: string;
  visible: boolean;
  familyName: string;
  initial: UIMessage[];
  status: AgentStatus;
  modelId: string;
  familyId: string | null;
  page: string;
}) {
  const client = useQueryClient();
  const context = useRef<Context>({ personId: status.personId, modelId, familyId, page });
  useEffect(() => {
    context.current = { personId: status.personId, modelId, familyId, page };
  }, [status.personId, modelId, familyId, page]);
  // The transport reads the latest context only when a request is sent.
  // eslint-disable-next-line react-hooks/refs
  const [transport] = useState(() => createTransport(() => context.current));
  const finishedWrites = useRef(
    new Set(initial.flatMap((m) => m.parts.flatMap((p) => (isToolUIPart(p) && p.state === "output-available" ? [p.toolCallId] : [])))),
  );
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const { messages, sendMessage, status: state, error, addToolApprovalResponse } = useChat({
    id,
    messages: initial,
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    onFinish: ({ message }) => {
      void client.invalidateQueries({ queryKey: ["agent", "conversations"] });
      const writes = message.parts.filter(
        (part) => isToolUIPart(part) && part.state === "output-available" && status.writeTools.includes(getToolName(part)) && !finishedWrites.current.has(part.toolCallId),
      ) as ToolPart[];
      if (writes.length) {
        writes.forEach((part) => finishedWrites.current.add(part.toolCallId));
        void client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "agent" });
      }
    },
  });
  const busy = state === "submitted" || state === "streaming";
  const attachments = useAttachments(status.personId, status.models, setNotice);
  const picker = useRef<HTMLInputElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const focusComposer = () => composer.current?.focus();
  const [dragging, setDragging] = useState(false);
  const kinds = [...attachments.kinds, ...sentKinds(messages)].join(",");
  useEffect(() => onKinds(kinds), [kinds, onKinds]);
  const tokens = useMemo(() => findFieldTokens(messages.filter((m) => m.role === "assistant").map(messageText).join("\n")), [messages]);
  const fields = useAgentFields(tokens);
  const names = useMemo(
    () =>
      collectNames(
        messages.flatMap((m) => m.parts.flatMap((p) => (isToolUIPart(p) && p.output && !isWebTool(getToolName(p)) ? [p.output] : []))),
        new Map(familyId && familyName ? [[familyId, familyName]] : []),
      ),
    [messages, familyId, familyName],
  );

  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = scroller.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages, state]);

  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    const files = event.clipboardData && !event.defaultPrevented ? pastedFiles(event.clipboardData) : [];
    if (!files.length) return;
    event.preventDefault();
    attachments.add(files);
    focusComposer();
  });
  // A paste anywhere in the assistant reaches the composer. Clicking the conversation leaves focus on the page body.
  useEffect(() => {
    if (!visible) return;
    const panel = composer.current?.closest("#agent-panel");
    if (!panel) return;
    // Right after opening, focus is still on the button that opened the assistant.
    const inPanel = (target: EventTarget | null) =>
      target instanceof Element && (panel.contains(target) || target.closest('[aria-controls="agent-panel"]') !== null);
    let engaged = document.activeElement === document.body || inPanel(document.activeElement);
    const track = (event: Event) => {
      engaged = inPanel(event.target);
    };
    const paste = (event: ClipboardEvent) => {
      if (inPanel(event.target) || (engaged && event.target === document.body)) onPaste(event);
    };
    document.addEventListener("pointerdown", track, true);
    document.addEventListener("focusin", track, true);
    document.addEventListener("paste", paste);
    return () => {
      document.removeEventListener("pointerdown", track, true);
      document.removeEventListener("focusin", track, true);
      document.removeEventListener("paste", paste);
    };
  }, [visible]);

  function submit(event?: FormEvent) {
    event?.preventDefault();
    const text = draft.trim();
    if ((!text && !attachments.pending.length) || busy || attachments.uploading) return;
    const problem = unsafeChatMessage(text, fields.revealedValues());
    setNotice(problem);
    if (problem) return;
    setDraft("");
    const files = attachments.take();
    void sendMessage(!files.length ? { text } : text ? { text, files } : { files });
  }

  const last = messages.at(-1);
  const suggestions = status.child
    ? ["I want to suggest a meal", "What chores do I have?", "What's due for school?"]
    : ["I want to suggest a meal", "Help me find a gift for someone", "What's on the calendar this week?"];

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        setDragging(false);
        attachments.add([...event.dataTransfer.files]);
      }}
    >
      {dragging ? (
        <div className="pointer-events-none absolute inset-2 z-10 flex items-center justify-center rounded-lg border-2 border-dashed border-primary bg-background/90 text-sm font-medium">
          Drop files to attach them
        </div>
      ) : null}
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-4 py-4" role="log" aria-label="Assistant conversation">
        <div className="flex flex-col gap-4 wrap-anywhere">
          {status.child ? (
            <p className="rounded-lg bg-muted p-3 text-sm">
              <strong>This is an AI helper, not a real person.</strong> It can make mistakes. Don&apos;t share passwords or private
              details, and ask a grown-up about anything important.
            </p>
          ) : null}
          {messages.length === 0 ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted-foreground">How can I help?</p>
              {suggestions.map((text) => (
                <Button key={text} type="button" variant="outline" className="justify-start" onClick={() => void sendMessage({ text })}>
                  {text}
                </Button>
              ))}
            </div>
          ) : null}
          {messages.map((message) =>
            message.role === "user" && fileParts(message).length ? (
              <div key={message.id} className="ml-8 flex max-w-[calc(100%-2rem)] flex-col items-end gap-2 self-end">
                <SentAttachments parts={fileParts(message)} />
                {messageText(message) ? (
                  <p className="max-w-full rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground">
                    {messageText(message)}
                  </p>
                ) : null}
              </div>
            ) : message.role === "user" ? (
              <p key={message.id} className="ml-8 max-w-[calc(100%-2rem)] self-end rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground">
                {messageText(message)}
              </p>
            ) : (
              <div key={message.id} className="flex flex-col gap-2">
                {message.parts.map((part, index) =>
                  part.type === "text" ? (
                    part.text ? (
                      <AgentMarkdown
                        key={index}
                        text={part.text}
                        allowExternalLinks={!status.child}
                        renderToken={(token) => <AgentFieldToken token={token} source={fields} />}
                      />
                    ) : null
                  ) : isToolUIPart(part) ? (
                    <ToolActivity
                      key={part.toolCallId}
                      part={part}
                      names={names}
                      child={status.child}
                      active={message === last && (part.state !== "approval-requested" || !busy)}
                      onDecide={(approvalId, approved) => void addToolApprovalResponse({ id: approvalId, approved })}
                    />
                  ) : null,
                )}
              </div>
            ),
          )}
          {state === "submitted" ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden /> Thinking…
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {errorMessage(error)}
            </p>
          ) : null}
        </div>
      </div>
      <form onSubmit={submit} className="flex flex-col gap-2 border-t p-3">
        {notice ? (
          <p role="alert" className="text-sm text-destructive">
            {notice}
          </p>
        ) : null}
        {switchedTo ? (
          <p role="status" className="text-xs text-muted-foreground">
            Switched to {switchedTo} so the assistant can read your attachments.
          </p>
        ) : null}
        <div className="rounded-lg border border-input bg-card transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-field">
          {attachments.pending.length ? (
            <div className="px-2 pt-2">
              <PendingAttachments attachments={attachments} onRemoved={focusComposer} />
            </div>
          ) : null}
          <Textarea
            ref={composer}
            aria-label="Message the assistant"
            placeholder="Ask the assistant…"
            className="max-h-40 min-h-16 resize-none border-0 focus-visible:ring-0 dark:bg-transparent"
            maxLength={AGENT_MESSAGE_MAX}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setNotice(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit();
              }
            }}
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            accept={ATTACHMENT_ACCEPT}
            aria-label="Choose files to attach"
            onChange={(event) => {
              attachments.add([...(event.target.files ?? [])]);
              event.target.value = "";
            }}
          />
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Attach files" title="Attach images or documents" onClick={() => picker.current?.click()}>
            <Paperclip aria-hidden />
          </Button>
          <p className="flex-1 text-xs text-muted-foreground">AI can make mistakes. Check important details.</p>
          <Button type="submit" size="sm" disabled={busy || attachments.uploading || (!draft.trim() && !attachments.pending.length)}>
            Send
          </Button>
        </div>
      </form>
    </div>
  );
}

const newChat = () => ({ id: generateId(), messages: [] as UIMessage[] });

export default function AgentPanel({
  status,
  open,
  onClose,
  familyId,
  familyName,
  page,
}: {
  familyName: string;
  status: AgentStatus;
  open: boolean;
  onClose: () => void;
  familyId: string | null;
  page: string;
}) {
  const client = useQueryClient();
  const [chat, setChat] = useState(newChat);
  const [chosen, setChosen] = useState(status.defaultModelId ?? "");
  const [showHistory, setShowHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reported, setReported] = useState<{ chatId: string; kinds: string } | null>(null);
  const chatId = chat.id;
  const onKinds = useCallback((kinds: string) => setReported({ chatId, kinds }), [chatId]);
  const kinds: AttachmentKind[] =
    reported?.chatId === chatId ? (reported.kinds.split(",").filter(Boolean) as AttachmentKind[]) : sentKinds(chat.messages);
  const wanted = status.models.find((model) => model.id === chosen) ?? status.models.find((model) => model.id === status.defaultModelId);
  const active = wanted && (modelForAttachments(status.models, wanted, kinds) ?? wanted);
  const modelId = active?.id ?? "";
  const historyKey = ["agent", "conversations", status.personId];
  const history = useQuery({
    queryKey: historyKey,
    queryFn: async () => (await api<{ conversations: AgentConversationSummary[] }>("/api/agent/conversations")).conversations,
    enabled: showHistory,
  });

  async function openChat(id: string) {
    setError(null);
    try {
      const { conversation } = await api<{ conversation: AgentConversationSummary & { messages: UIMessage[] } }>(
        `/api/agent/conversations/${encodeURIComponent(id)}`,
      );
      setChat({ id: conversation.id, messages: conversation.messages });
      if (conversation.modelId) setChosen(conversation.modelId);
      setShowHistory(false);
    } catch (cause) {
      setError(errorMessage(cause as Error));
    }
  }

  async function removeChat(id: string) {
    setError(null);
    try {
      await api(`/api/agent/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (id === chat.id) setChat(newChat());
      await client.invalidateQueries({ queryKey: historyKey });
    } catch (cause) {
      setError(errorMessage(cause as Error));
    }
  }

  return (
    <aside
      id="agent-panel"
      aria-label="AI assistant"
      className={cn(
        "fixed inset-0 z-40 flex-col bg-agent-panel text-foreground md:static md:z-auto md:w-96 md:shrink-0 md:border-l md:border-border",
        open ? "flex" : "hidden",
      )}
    >
      <div className="flex h-14 shrink-0 items-center gap-1 border-b bg-header px-3 text-foreground dark:bg-transparent">
        <div className="relative min-w-0 flex-1">
          {/* Browsers pin the native arrow to the edge, so draw our own with even spacing. */}
          <select
            aria-label="AI model"
            className="block h-8 w-full appearance-none truncate rounded-md border bg-header pr-8 pl-3 text-sm dark:border-input dark:bg-secondary"
            value={modelId}
            title={status.models.find((model) => model.id === modelId)?.description}
            onChange={(event) => setChosen(event.target.value)}
          >
            {AI_PROVIDERS.map((provider) => {
              const models = status.models.filter((model) => model.provider === provider);
              return models.length ? (
                <optgroup key={provider} label={AI_PROVIDER_LABELS[provider]}>
                  {models.map((model) => {
                    const fits = model.id === modelId || modelFitsAttachments(status.models, model, kinds);
                    return (
                      <option key={model.id} value={model.id} disabled={!fits}>
                        {model.displayName}
                        {fits ? "" : " (unavailable with attachments)"}
                      </option>
                    );
                  })}
                </optgroup>
              ) : null;
            })}
          </select>
          <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 text-muted-foreground" />
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label="Past chats" aria-pressed={showHistory} onClick={() => setShowHistory((v) => !v)}>
          <History aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="New chat"
          onClick={() => {
            setChat(newChat());
            setShowHistory(false);
          }}
        >
          <SquarePen aria-hidden />
        </Button>
        <Button type="button" variant="ghost" size="icon" aria-label="Close assistant" onClick={onClose}>
          <X aria-hidden />
        </Button>
      </div>
      {showHistory ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <h2 className="mb-2 px-1 text-sm font-semibold">Past chats</h2>
          {error ? <p className="px-1 text-sm text-destructive">{error}</p> : null}
          {history.data?.length === 0 ? <p className="px-1 text-sm text-muted-foreground">No past chats yet.</p> : null}
          <ul className="flex flex-col gap-1">
            {history.data?.map((item) => (
              <li key={item.id} className="flex items-center gap-1">
                <button type="button" className="min-w-0 flex-1 rounded-md px-2 py-1.5 text-left hover:bg-muted" onClick={() => void openChat(item.id)}>
                  <span className="block truncate text-sm">{item.title}</span>
                  <span className="block text-xs text-muted-foreground">{new Date(item.updatedAt).toLocaleDateString()}</span>
                </button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Delete chat ${item.title}`} onClick={() => void removeChat(item.id)}>
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className={cn("min-h-0 flex-1 flex-col", showHistory ? "hidden" : "flex")}>
        <Conversation key={chat.id} id={chat.id} visible={open && !showHistory} initial={chat.messages} status={status} modelId={modelId} switchedTo={active && active.id !== wanted?.id ? active.displayName : null} onKinds={onKinds} familyId={familyId} familyName={familyName} page={page} />
      </div>
    </aside>
  );
}
