"use client";

import { CheckField, SelectField, WidgetBody, WidgetMessage, WidgetQuery, WidgetRow, type SettingsProps, type WidgetProps } from "@/components/dashboard/widget-kit";
import { Badge } from "@/components/ui/badge";
import { useConversations } from "@/hooks/use-chat";
import { messagePreview } from "@/lib/message-attachments";

export default function MessagesWidget({ settings }: WidgetProps<"messages">) {
  const query = useConversations();
  return (
    <WidgetQuery query={query} label="Messages">
      {({ conversations }) => {
        const shown = conversations
          .filter((item) => !settings.unreadOnly || item.unreadCount > 0)
          .sort((a, b) => (b.lastMessage?.createdAt ?? "").localeCompare(a.lastMessage?.createdAt ?? ""))
          .slice(0, settings.limit);
        if (shown.length === 0) {
          return <WidgetMessage>{settings.unreadOnly ? "You're all caught up." : "No conversations yet."}</WidgetMessage>;
        }
        return (
          <WidgetBody>
            <div className="flex flex-col">
              {shown.map((item) => (
                <WidgetRow
                  key={item.id}
                  href={`/messages/${item.id}`}
                  title={item.title}
                  detail={item.lastMessage ? `${item.lastMessage.senderName}: ${messagePreview(item.lastMessage)}` : "No messages yet"}
                  aside={item.unreadCount > 0 ? <Badge aria-label={`${item.unreadCount} unread`}>{item.unreadCount}</Badge> : null}
                />
              ))}
            </div>
          </WidgetBody>
        );
      }}
    </WidgetQuery>
  );
}

export function Settings({ settings, onChange }: SettingsProps<"messages">) {
  return (
    <>
      <CheckField label="Unread only" checked={settings.unreadOnly} onChange={(unreadOnly) => onChange({ unreadOnly })} />
      <SelectField
        label="Conversations to show"
        value={String(settings.limit)}
        options={[...new Set([3, 5, 10, 20, settings.limit])].sort((a, b) => a - b).map((n) => [String(n), String(n)] as const)}
        onChange={(value) => onChange({ limit: Number(value) })}
      />
    </>
  );
}
