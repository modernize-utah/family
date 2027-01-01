"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useMe } from "@/hooks/use-me";
import { readPanelCollapsed, writePanelCollapsed } from "@/lib/panel-collapse";

const listeners = new Set<() => void>();

export function emitPanelCollapse() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function usePanelCollapsed(panelName: string, defaultCollapsed = false) {
  const me = useMe();
  const userId = me.data?.userId || me.data?.person.id || "";
  const collapsed = useSyncExternalStore(
    subscribe,
    () => (userId ? readPanelCollapsed(userId, panelName, defaultCollapsed) : defaultCollapsed),
    () => defaultCollapsed,
  );

  const setCollapsed = useCallback(
    (next: boolean | ((current: boolean) => boolean)) => {
      const current = userId ? readPanelCollapsed(userId, panelName, defaultCollapsed) : defaultCollapsed;
      const value = typeof next === "function" ? next(current) : next;
      if (userId) {
        writePanelCollapsed(userId, panelName, value);
        emitPanelCollapse();
      }
    },
    [defaultCollapsed, panelName, userId],
  );

  return [collapsed, setCollapsed] as const;
}
