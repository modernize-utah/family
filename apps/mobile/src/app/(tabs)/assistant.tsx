import { useChat } from "@ai-sdk/react";
import {
  AGENT_MESSAGE_MAX,
  approvalFields,
  collectNames,
  errorMessage,
  FIELD_TOKEN_PATTERN,
  humanize,
  unsafeChatMessage,
  type AgentChatRequest,
  type AgentConversationSummary,
  type AgentStatus,
} from "@family/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DefaultChatTransport, getToolName, isToolUIPart, lastAssistantMessageIsCompleteWithApprovalResponses, type UIMessage } from "ai";
import { randomUUID } from "expo-crypto";
import { useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View, type ScrollViewInstance } from "react-native";
import { Button, Card, Input, Label, Loading, Screen, useColors } from "@/components/ui";
import { api, API_URL, chatFetch, useDefaultFamily } from "@/lib/session";

type Context = Omit<AgentChatRequest, "conversationId" | "message" | "attachmentIds" | "approvals" | "timeZone">;
type ToolPart = Extract<UIMessage["parts"][number], { toolCallId: string }>;

const messageText = (message: UIMessage) => message.parts.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n");

/** Light cleanup until the app has a full markdown renderer. */
const readable = (text: string) =>
  text
    .replace(FIELD_TOKEN_PATTERN, "[private field, view on the website]")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^(\s*)[-*]\s+/gm, "$1• ");

function createTransport(read: () => Context) {
  return new DefaultChatTransport({
    api: `${API_URL}/api/agent/chat`,
    fetch: chatFetch,
    prepareSendMessagesRequest: ({ id, messages }) => {
      const last = messages[messages.length - 1];
      const body: AgentChatRequest = { ...read(), conversationId: id, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" };
      if (last.role === "user") {
        body.message = messageText(last);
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

function ToolActivity({ part, names, active, onDecide }: { part: ToolPart; names: Map<string, string>; active: boolean; onDecide: (id: string, approved: boolean) => void }) {
  const name = getToolName(part);
  const title = part.title || humanize(name);
  if (part.state === "approval-requested" && active) {
    return (
      <Card>
        <Label heading>{title}?</Label>
        {approvalFields(name, part.input, names).map((field) => (
          <View key={field.key}>
            <Label muted>{field.label}</Label>
            {"text" in field ? (
              <Label>{field.text}</Label>
            ) : (
              field.items.map((item, index) => (
                <View key={index}>
                  <Label>{field.ordered ? `${index + 1}. ` : "• "}{item.text}</Label>
                  {item.details.map((detail) => <Label key={detail} muted style={{ marginLeft: 16 }}>{detail}</Label>)}
                </View>
              ))
            )}
          </View>
        ))}
        <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
          <Button label="Cancel" secondary onPress={() => onDecide(part.approval.id, false)} />
          <Button label="Approve" onPress={() => onDecide(part.approval.id, true)} />
        </View>
      </Card>
    );
  }
  const output = part.output as { error?: unknown } | undefined;
  const failure = part.state === "output-error" ? part.errorText : typeof output?.error === "string" ? output.error : null;
  const skipped = part.state === "output-denied" || part.state === "approval-requested" || (part.state === "approval-responded" && !part.approval.approved);
  const done = part.state === "output-available";
  if (name === "load_tools" && (done || failure)) return null;
  return (
    <Label muted style={{ fontSize: 13, lineHeight: 18 }}>
      {failure ? "! " : done ? "✓ " : "– "}
      {title}
      {failure ? `: ${failure}` : skipped ? " (cancelled)" : ""}
    </Label>
  );
}

function Conversation({ id, initial, status, modelId }: { id: string; initial: UIMessage[]; status: AgentStatus; modelId: string }) {
  const c = useColors();
  const client = useQueryClient();
  const family = useDefaultFamily().data;
  const familyId = family?.id ?? null;
  const context = useRef<Context>({ personId: status.personId, modelId, familyId, page: "/home" });
  useEffect(() => {
    context.current = { personId: status.personId, modelId, familyId, page: "/home" };
  }, [status.personId, modelId, familyId]);
  const [transport] = useState(() => createTransport(() => context.current));
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const scroller = useRef<ScrollViewInstance>(null);

  const { messages, sendMessage, status: state, error, addToolApprovalResponse } = useChat({
    id,
    messages: initial,
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    onFinish: ({ message }) => {
      void client.invalidateQueries({ queryKey: ["agent", "conversations"] });
      if (message.parts.some((part) => isToolUIPart(part) && part.state === "output-available" && status.writeTools.includes(getToolName(part)))) {
        void client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "agent" });
      }
    },
  });
  const busy = state === "submitted" || state === "streaming";
  const names = useMemo(
    () => collectNames(messages.flatMap((m) => m.parts.flatMap((p) => (isToolUIPart(p) && p.output ? [p.output] : []))), new Map(family ? [[family.id, family.name]] : [])),
    [messages, family],
  );
  const last = messages[messages.length - 1];

  function send(value: string) {
    const text = value.trim();
    if (!text || busy) return;
    const problem = unsafeChatMessage(text);
    setNotice(problem);
    if (problem) return;
    setDraft("");
    void sendMessage({ text });
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView ref={scroller} contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled" onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}>
        {status.child ? (
          <Card>
            <Label>This is an AI helper, not a real person. It can make mistakes. Don't share passwords or private details, and ask a grown-up about anything important.</Label>
          </Card>
        ) : null}
        {messages.length === 0 ? (
          <>
            <Label muted>How can I help?</Label>
            {(status.child ? ["What chores do I have?", "What's due for school?"] : ["What's on my lists?", "What's on the calendar this week?"]).map((text) => (
              <Button key={text} label={text} secondary onPress={() => send(text)} />
            ))}
          </>
        ) : null}
        {messages.map((message) =>
          message.role === "user" ? (
            <View key={message.id} style={{ alignSelf: "flex-end", maxWidth: "85%", backgroundColor: c.accent, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 }}>
              <Label style={{ color: c.onAccent }}>{messageText(message) || "Attachment"}</Label>
            </View>
          ) : (
            <View key={message.id} style={{ gap: 8 }}>
              {message.parts.map((part, index) =>
                part.type === "text" ? (
                  part.text ? <Label key={index} selectable>{readable(part.text)}</Label> : null
                ) : isToolUIPart(part) ? (
                  <ToolActivity
                    key={part.toolCallId}
                    part={part}
                    names={names}
                    active={message === last && (part.state !== "approval-requested" || !busy)}
                    onDecide={(approvalId, approved) => void addToolApprovalResponse({ id: approvalId, approved })}
                  />
                ) : null,
              )}
            </View>
          ),
        )}
        {state === "submitted" ? <Label muted>Thinking…</Label> : null}
        {error ? <Label danger>{errorMessage(error)}</Label> : null}
      </ScrollView>
      <View style={{ padding: 12, gap: 6, borderTopWidth: 1, borderColor: c.border }}>
        {notice ? <Label danger>{notice}</Label> : null}
        <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
          <Input style={{ flex: 1, maxHeight: 120 }} multiline maxLength={AGENT_MESSAGE_MAX} placeholder="Ask the assistant…" accessibilityLabel="Message the assistant" value={draft} onChangeText={(value) => { setDraft(value); setNotice(null); }} />
          <Button label="Send" disabled={busy || !draft.trim()} onPress={() => send(draft)} />
        </View>
        <Label muted style={{ fontSize: 12, lineHeight: 16 }}>AI can make mistakes. Check important details.</Label>
      </View>
    </KeyboardAvoidingView>
  );
}

type Chat = { id: string; messages: UIMessage[]; modelId?: string | null };
const newChat = (): Chat => ({ id: randomUUID(), messages: [] });

export default function Assistant() {
  const status = useQuery({ queryKey: ["agent", "status"], queryFn: () => api<AgentStatus>("/api/agent") }).data;
  const [chat, setChat] = useState(newChat);
  const [history, setHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const past = useQuery({
    queryKey: ["agent", "conversations", status?.personId],
    queryFn: async () => (await api<{ conversations: AgentConversationSummary[] }>("/api/agent/conversations")).conversations,
    enabled: history,
  });

  if (!status?.available) return <Screen><Loading /></Screen>;
  const modelId = status.models.find((model) => model.id === chat.modelId)?.id ?? status.defaultModelId ?? "";

  async function openChat(id: string) {
    setError(null);
    try {
      const { conversation } = await api<{ conversation: AgentConversationSummary & { messages: UIMessage[] } }>(`/api/agent/conversations/${encodeURIComponent(id)}`);
      setChat(conversation);
      setHistory(false);
    } catch (cause) {
      setError(errorMessage(cause as Error));
    }
  }

  return (
    <Screen scroll={false}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 8 }}>
        <Label heading style={{ flex: 1 }}>Assistant</Label>
        <Button label={history ? "Back" : "History"} secondary onPress={() => setHistory((value) => !value)} />
        <Button label="New" secondary onPress={() => { setChat(newChat()); setHistory(false); }} />
      </View>
      {history ? (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }}>
          {error || past.error ? <Label danger>{error ?? past.error?.message}</Label> : null}
          {past.isPending ? <Loading /> : null}
          {past.data?.length === 0 ? <Label muted>No past chats yet.</Label> : null}
          {past.data?.map((item) => (
            <Pressable key={item.id} accessibilityRole="button" onPress={() => void openChat(item.id)} style={{ paddingVertical: 10 }}>
              <Label numberOfLines={1}>{item.title}</Label>
              <Label muted style={{ fontSize: 13 }}>{new Date(item.updatedAt).toLocaleDateString()}</Label>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      <View style={{ flex: 1, display: history ? "none" : "flex" }}>
        <Conversation key={chat.id} id={chat.id} initial={chat.messages} status={status} modelId={modelId} />
      </View>
    </Screen>
  );
}
