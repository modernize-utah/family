const PREFIX = "family.panel.collapsed";

export function panelCollapseKey(userId: string, panelName: string) {
  return `${PREFIX}.${userId}.${panelName}`;
}

export function readPanelCollapsed(userId: string, panelName: string, fallback = false) {
  if (!userId || typeof window === "undefined") {
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(panelCollapseKey(userId, panelName));
    if (raw === "1") return true;
    if (raw === "0") return false;
    return fallback;
  } catch {
    return fallback;
  }
}

export function writePanelCollapsed(userId: string, panelName: string, collapsed: boolean) {
  if (!userId || typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(panelCollapseKey(userId, panelName), collapsed ? "1" : "0");
  } catch {
    // Storage can be unavailable in private browsing.
  }
}
