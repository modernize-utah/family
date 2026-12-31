"use client";

import { useQuery } from "@tanstack/react-query";
import type { AgentStatus } from "@/lib/ai";
import { api } from "@/lib/api";

export const OPEN_AGENT_EVENT = "family:open-agent";

export function useAgentStatus(personId: string | undefined) {
  return useQuery({
    queryKey: ["agent", "status", personId],
    queryFn: () => api<AgentStatus>("/api/agent"),
    enabled: Boolean(personId),
    staleTime: 5 * 60_000,
    retry: false,
  });
}
