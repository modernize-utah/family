import { ApiError, canManageFamilyMembers, localDateKey, type Family, type Turn } from "@family/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { api, useFamilyMembers, useMe, useTurn } from "./session";

export const todayKey = () => localDateKey(new Date());

export function openChore(id: string, familyId: string) {
  router.push({ pathname: "/chore/[id]", params: { id, family: familyId } });
}

/** Finds which of the person's families a responsibility belongs to. Notifications don't say. */
async function locateChore(key: string) {
  const { families } = await api<{ families: Family[] }>("/api/v1/families");
  for (const family of [...families].sort((a, b) => Number(b.default) - Number(a.default))) {
    try {
      const { turn } = await api<{ turn: Turn }>(`/api/v1/families/${family.id}/turns/${encodeURIComponent(key)}`);
      return turn;
    } catch (error) {
      if (!(error instanceof ApiError && (error.status === 404 || error.status === 403))) throw error;
    }
  }
  throw new ApiError("This item no longer exists or isn't shared with you.", 404);
}

export function useChore(key: string, familyId: string | undefined) {
  const client = useQueryClient();
  const located = useQuery({
    queryKey: ["turns", "locate", key],
    enabled: Boolean(key) && !familyId,
    retry: false,
    queryFn: async () => {
      const turn = await locateChore(key);
      client.setQueryData(["turns", turn.familyId, key], turn);
      return turn.familyId;
    },
  });
  const family = familyId || located.data || "";
  const turn = useTurn(family, key);
  return {
    turn: turn.data,
    error: located.error ?? turn.error,
    refresh: () => (family ? turn.refetch() : located.refetch()),
  };
}

export function useViewer(familyId: string) {
  const me = useMe();
  const members = useFamilyMembers(familyId);
  const id = me.data?.person.id ?? "";
  const member = members.data?.find((item) => item.personId === id);
  return { id, canHelp: Boolean(member && canManageFamilyMembers(member)), loading: !id || (Boolean(familyId) && members.isPending), error: me.error ?? members.error, refresh: () => Promise.all([me.refetch(), members.refetch()]) };
}
