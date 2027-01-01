import type { AddRelativeInput, CollapseState, PedigreeView } from "@/lib/pedigree/types";

const emptyCollapse = (): CollapseState => ({ ancestors: [], descendants: [] });

export type PendingTreeMutation = {
  id: string;
  kind: "addRelative";
  input: AddRelativeInput;
  tempPersonId?: string;
};

export type TreeStore = {
  rootPersonId?: string;
  collapse: CollapseState;
  view: PedigreeView | null;
  pending: PendingTreeMutation[];
  idMap: Record<string, string>;
  removedPersonIds: string[];
  removedLinkKeys: string[];
};

export function treeStoreKey(familyId: string) {
  return `family-tree:${familyId}`;
}

export function emptyTreeStore(): TreeStore {
  return { collapse: emptyCollapse(), view: null, pending: [], idMap: {}, removedPersonIds: [], removedLinkKeys: [] };
}

function asView(value: unknown): PedigreeView | null {
  if (!value || typeof value !== "object") return null;
  const view = value as PedigreeView;
  if (!Array.isArray(view.people) || !Array.isArray(view.links) || typeof view.rootPersonId !== "string") {
    return null;
  }
  return view;
}

export function readTreeStore(familyId: string): TreeStore {
  if (typeof window === "undefined") return emptyTreeStore();
  try {
    const raw = window.localStorage.getItem(treeStoreKey(familyId));
    if (!raw) return emptyTreeStore();
    const parsed = JSON.parse(raw) as Partial<TreeStore> & { collapse?: CollapseState };
    return {
      rootPersonId: parsed.rootPersonId,
      collapse: {
        ancestors: parsed.collapse?.ancestors ?? [],
        descendants: parsed.collapse?.descendants ?? [],
      },
      view: asView(parsed.view),
      pending: Array.isArray(parsed.pending) ? parsed.pending : [],
      idMap: parsed.idMap && typeof parsed.idMap === "object" ? parsed.idMap : {},
      removedPersonIds: Array.isArray(parsed.removedPersonIds) ? parsed.removedPersonIds.filter((id) => typeof id === "string") : [],
      removedLinkKeys: Array.isArray(parsed.removedLinkKeys) ? parsed.removedLinkKeys.filter((id) => typeof id === "string") : [],
    };
  } catch {
    return emptyTreeStore();
  }
}

export function writeTreeStore(familyId: string, store: TreeStore) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(
    treeStoreKey(familyId),
    JSON.stringify({
      rootPersonId: store.rootPersonId ?? store.view?.rootPersonId,
      collapse: store.collapse,
      view: store.view,
      pending: store.pending,
      idMap: store.idMap,
      removedPersonIds: store.removedPersonIds,
      removedLinkKeys: store.removedLinkKeys,
    }),
  );
}

export function readTreePrefs(familyId: string): { rootPersonId?: string; collapse: CollapseState } {
  const store = readTreeStore(familyId);
  return { rootPersonId: store.rootPersonId, collapse: store.collapse };
}

export function writeTreePrefs(familyId: string, prefs: { rootPersonId: string; collapse: CollapseState }) {
  const store = readTreeStore(familyId);
  writeTreeStore(familyId, { ...store, rootPersonId: prefs.rootPersonId, collapse: prefs.collapse });
}
