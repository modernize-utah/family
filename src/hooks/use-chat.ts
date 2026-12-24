"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ChatMessage, ConversationDetail, ConversationSummary } from "@/server/chat/types";

export function useConversations() {
  return useQuery({
    queryKey: ["conversations"],
    queryFn: () => api<{ conversations: ConversationSummary[]; unreadCount: number }>("/api/v1/conversations"),
    refetchInterval: 4000,
  });
}

export function useConversation(conversationId: string) {
  return useQuery({
    queryKey: ["conversations", conversationId],
    queryFn: async () => {
      const body = await api<{ conversation: ConversationDetail }>(`/api/v1/conversations/${conversationId}`);
      return body.conversation;
    },
    enabled: Boolean(conversationId),
    refetchInterval: 4000,
  });
}

export function useConversationMessages(conversationId: string) {
  return useQuery({
    queryKey: ["conversations", conversationId, "messages"],
    queryFn: async () => {
      const body = await api<{ messages: ChatMessage[] }>(`/api/v1/conversations/${conversationId}/messages`);
      return body.messages;
    },
    enabled: Boolean(conversationId),
    refetchInterval: 4000,
  });
}

export function useFamilyConversation(familyId: string) {
  return useQuery({
    queryKey: ["families", familyId, "conversation"],
    queryFn: async () => {
      const body = await api<{ conversation: ConversationDetail }>(`/api/v1/families/${familyId}/conversation`);
      return body.conversation;
    },
    enabled: Boolean(familyId),
  });
}

export function useSendMessage(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: string) =>
      api<{ message: ChatMessage }>(`/api/v1/conversations/${conversationId}/messages`, {
        method: "POST",
        body: JSON.stringify({ body }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
      await queryClient.invalidateQueries({ queryKey: ["conversations", conversationId, "messages"] });
    },
  });
}

export function useMarkConversationRead(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<void>(`/api/v1/conversations/${conversationId}/read`, {
        method: "POST",
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
  });
}

export function useOpenDm() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (personId: string) => {
      const body = await api<{ conversation: ConversationDetail }>("/api/v1/conversations/dm", {
        method: "POST",
        body: JSON.stringify({ personId }),
      });
      return body.conversation;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
  });
}

export function useOpenThread() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (personIds: string[]) => {
      const body = await api<{ conversation: ConversationDetail }>("/api/v1/conversations", {
        method: "POST",
        body: JSON.stringify({ personIds }),
      });
      return body.conversation;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
  });
}
