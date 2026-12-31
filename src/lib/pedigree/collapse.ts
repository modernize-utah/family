import type { CollapseState } from "@/lib/pedigree/types";

const empty = (): CollapseState => ({ ancestors: [], descendants: [] });

export function collapseStorageKey(familyId: string) {
  return `family-tree:${familyId}`;
}

export function readTreePrefs(familyId: string): { rootPersonId?: string; collapse: CollapseState } {
  if (typeof window === "undefined") return { collapse: empty() };
  try {
    const raw = window.localStorage.getItem(collapseStorageKey(familyId));
    if (!raw) return { collapse: empty() };
    const parsed = JSON.parse(raw) as { rootPersonId?: string; collapse?: CollapseState };
    return {
      rootPersonId: parsed.rootPersonId,
      collapse: {
        ancestors: parsed.collapse?.ancestors ?? [],
        descendants: parsed.collapse?.descendants ?? [],
      },
    };
  } catch {
    return { collapse: empty() };
  }
}

export function writeTreePrefs(familyId: string, prefs: { rootPersonId: string; collapse: CollapseState }) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(collapseStorageKey(familyId), JSON.stringify(prefs));
}

export function toggleId(list: string[], id: string) {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}
