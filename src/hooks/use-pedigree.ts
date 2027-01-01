"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import {
  addRelativeDependsOnLocalId,
  applyAddRelative,
  createLocalPersonId,
  mergeServerPedigree,
  presentPedigree,
  remapAddRelativeInput,
  remapPedigreeIds,
} from "@/lib/pedigree/graph";
import {
  emptyTreeStore,
  readTreeStore,
  writeTreeStore,
  type PendingTreeMutation,
  type TreeStore,
} from "@/lib/pedigree/tree-store";
import type { AddRelativeInput, CollapseState, LinkExistingInput, PedigreePerson, PedigreeRelation, PedigreeView } from "@/lib/pedigree/types";

function pendingLocalIds(store: TreeStore) {
  return new Set(store.pending.flatMap((item) => (item.tempPersonId ? [item.tempPersonId] : [])));
}

export function usePedigree(familyId: string, rootPersonId?: string) {
  return useQuery({
    queryKey: ["families", familyId, "pedigree", rootPersonId ?? ""],
    queryFn: async () => {
      const query = rootPersonId ? `?rootPersonId=${encodeURIComponent(rootPersonId)}` : "";
      return (await api<{ pedigree: PedigreeView }>(`/api/v1/families/${familyId}/pedigree${query}`)).pedigree;
    },
    enabled: Boolean(familyId),
  });
}

export function useFamilyTreeState(familyId: string) {
  const queryClient = useQueryClient();
  const [hydrated, setHydrated] = useState(false);
  const [store, setStore] = useState<TreeStore>(emptyTreeStore);
  const [syncError, setSyncError] = useState<string | null>(null);
  const storeRef = useRef(store);
  const draining = useRef(false);
  const syncAttempts = useRef(0);
  const personPatches = useRef<Record<string, Partial<PedigreePerson>>>({});

  const persist = useCallback(
    (next: TreeStore) => {
      storeRef.current = next;
      setStore(next);
      writeTreeStore(familyId, next);
    },
    [familyId],
  );

  useLayoutEffect(() => {
    const loaded = readTreeStore(familyId);
    storeRef.current = loaded;
    personPatches.current = {};
    setStore(loaded);
    setHydrated(true);
  }, [familyId]);

  const server = useQuery({
    queryKey: ["families", familyId, "pedigree"],
    queryFn: async () => (await api<{ pedigree: PedigreeView }>(`/api/v1/families/${familyId}/pedigree`)).pedigree,
    enabled: Boolean(familyId) && hydrated,
  });

  useEffect(() => {
    if (!server.data) return;
    const current = storeRef.current;
    const merged = mergeServerPedigree(current.view, server.data, pendingLocalIds(current));
    const people = merged.people.map((person) => {
      const patch = personPatches.current[person.personId];
      if (!patch) return person;
      const caughtUp = Object.entries(patch).every(([key, value]) => person[key as keyof PedigreePerson] === value);
      if (caughtUp) {
        delete personPatches.current[person.personId];
        return person;
      }
      return { ...person, ...patch, personId: person.personId };
    });
    const rootPersonId =
      current.rootPersonId && people.some((person) => person.personId === current.rootPersonId)
        ? current.rootPersonId
        : merged.rootPersonId;
    persist({
      ...current,
      rootPersonId,
      view: presentPedigree({ ...merged, people }, rootPersonId),
    });
  }, [persist, server.data]);

  const drain = useCallback(async () => {
    if (draining.current) return;
    draining.current = true;
    let saved = false;
    try {
      while (storeRef.current.pending.length) {
        const current = storeRef.current;
        const next = current.pending[0];
        if (!next) break;
        if (addRelativeDependsOnLocalId(next.input, current.idMap)) break;
        const input = remapAddRelativeInput(next.input, current.idMap);
        try {
          const result = await api<{ personId: string; pedigree?: PedigreeView }>(
            `/api/v1/families/${familyId}/pedigree/relatives`,
            { method: "POST", body: JSON.stringify(input) },
          );
          if (next.tempPersonId && !result.personId) {
            throw new Error("The saved person did not get an id");
          }
          const latest = storeRef.current;
          const idMap = next.tempPersonId ? { ...latest.idMap, [next.tempPersonId]: result.personId } : latest.idMap;
          const remapped = latest.view && next.tempPersonId ? remapPedigreeIds(latest.view, idMap) : latest.view;
          const pending = latest.pending.slice(1);
          const view = result.pedigree
            ? mergeServerPedigree(remapped, result.pedigree, new Set(pending.flatMap((item) => (item.tempPersonId ? [item.tempPersonId] : []))))
            : remapped;
          persist({
            ...latest,
            idMap,
            view,
            rootPersonId: latest.rootPersonId ? (idMap[latest.rootPersonId] ?? latest.rootPersonId) : latest.rootPersonId,
            pending,
          });
          saved = true;
          syncAttempts.current = 0;
          setSyncError(null);
          if (result.pedigree) {
            queryClient.setQueryData(["families", familyId, "pedigree"], result.pedigree);
          }
        } catch (error) {
          syncAttempts.current += 1;
          const message = error instanceof Error ? error.message : "Could not save the tree";
          setSyncError(message === "Request failed" ? "The server could not finish that request" : message);
          break;
        }
      }
    } finally {
      draining.current = false;
    }
    if (saved && !storeRef.current.pending.length) {
      void queryClient.invalidateQueries({ queryKey: ["families", familyId, "members"] });
      void queryClient.invalidateQueries({ queryKey: ["families", familyId, "extended-family"] });
    }
  }, [familyId, persist, queryClient]);

  useEffect(() => {
    if (!hydrated) return;
    void drain();
  }, [drain, hydrated, store.pending.length]);

  useEffect(() => {
    if (!syncError || syncAttempts.current >= 3) return;
    const timer = window.setTimeout(() => {
      void drain();
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [drain, syncError]);

  const setRootPersonId = useCallback(
    (rootPersonId: string) => {
      const current = storeRef.current;
      if (!current.view) {
        persist({ ...current, rootPersonId });
        return;
      }
      persist({
        ...current,
        rootPersonId,
        view: presentPedigree(current.view, rootPersonId),
      });
    },
    [persist],
  );

  const setCollapse = useCallback(
    (collapse: CollapseState | ((current: CollapseState) => CollapseState)) => {
      const current = storeRef.current;
      persist({
        ...current,
        collapse: typeof collapse === "function" ? collapse(current.collapse) : collapse,
      });
    },
    [persist],
  );

  const patchPerson = useCallback(
    (personId: string, patch: Partial<PedigreePerson>) => {
      const current = storeRef.current;
      if (!current.view) return;
      personPatches.current[personId] = { ...personPatches.current[personId], ...patch, personId };
      persist({
        ...current,
        view: presentPedigree(
          {
            ...current.view,
            people: current.view.people.map((person) => (person.personId === personId ? { ...person, ...patch, personId } : person)),
          },
          current.rootPersonId || current.view.rootPersonId,
        ),
      });
    },
    [persist],
  );

  const addRelative = useCallback(
    (input: AddRelativeInput) => {
      const current = storeRef.current;
      if (!current.view) {
        throw new Error("The tree is still loading");
      }
      const tempPersonId = input.personId ? undefined : createLocalPersonId();
      const personId = input.personId ?? tempPersonId!;
      const view = applyAddRelative(current.view, input, personId);
      const pending: PendingTreeMutation = {
        id: `pending_${crypto.randomUUID()}`,
        kind: "addRelative",
        input,
        tempPersonId,
      };
      persist({
        ...current,
        view,
        pending: [...current.pending, pending],
      });
      setSyncError(null);
    },
    [persist],
  );

  const view = store.view
    ? presentPedigree(store.view, store.rootPersonId || store.view.rootPersonId)
    : null;

  return {
    hydrated,
    view,
    collapse: store.collapse,
    pendingCount: store.pending.length,
    syncError,
    isLoading: !view && (!hydrated || server.isLoading),
    isError: !view && server.isError,
    setRootPersonId,
    setCollapse,
    addRelative,
    patchPerson,
  };
}

function useRefreshPedigree(familyId: string) {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["families", familyId, "pedigree"] }),
      queryClient.invalidateQueries({ queryKey: ["families", familyId, "members"] }),
      queryClient.invalidateQueries({ queryKey: ["families", familyId, "extended-family"] }),
    ]);
  };
}

export function useAddRelative(familyId: string) {
  const refresh = useRefreshPedigree(familyId);
  return useMutation({
    mutationFn: (input: AddRelativeInput) =>
      api<{ pedigree: PedigreeView }>(`/api/v1/families/${familyId}/pedigree/relatives`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: refresh,
  });
}

export function useLinkPedigreePerson(familyId: string) {
  const refresh = useRefreshPedigree(familyId);
  return useMutation({
    mutationFn: (input: LinkExistingInput) =>
      api<{ pedigree: PedigreeView }>(`/api/v1/families/${familyId}/pedigree/links`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: refresh,
  });
}

export function usePedigreeRelation(familyId: string, fromPersonId: string, toPersonId: string) {
  return useQuery({
    queryKey: ["families", familyId, "pedigree", "relation", fromPersonId, toPersonId],
    queryFn: async () =>
      (
        await api<{ relation: PedigreeRelation }>(
          `/api/v1/families/${familyId}/pedigree/relation?fromPersonId=${encodeURIComponent(fromPersonId)}&toPersonId=${encodeURIComponent(toPersonId)}`,
        )
      ).relation,
    enabled: Boolean(familyId && fromPersonId && toPersonId && fromPersonId !== toPersonId),
  });
}
