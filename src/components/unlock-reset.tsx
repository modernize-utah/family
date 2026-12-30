"use client";

import { createContext, useContext, useEffect, useState } from "react";

const UnlockResetContext = createContext(false);

/** Locks secret fields once per full page load. */
export function UnlockReset({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void fetch("/api/v1/secrets/lock", { method: "POST", credentials: "include" }).finally(() => {
      setReady(true);
    });
  }, []);

  return <UnlockResetContext.Provider value={ready}>{children}</UnlockResetContext.Provider>;
}

/**
 * Holds back pages that can show secret fields until the lock request finishes.
 * Public pages skip this gate so their content is in the server HTML, where
 * crawlers such as Google's OAuth verification check can read it.
 */
export function UnlockResetGate({ children }: { children: React.ReactNode }) {
  const ready = useContext(UnlockResetContext);
  if (!ready) {
    return null;
  }
  return children;
}
