import type { CollapseState } from "@/lib/pedigree/types";
import { readTreePrefs, treeStoreKey, writeTreePrefs } from "@/lib/pedigree/tree-store";

export { readTreePrefs, writeTreePrefs };

export function collapseStorageKey(familyId: string) {
  return treeStoreKey(familyId);
}

export function toggleId(list: string[], id: string) {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

export type { CollapseState };
