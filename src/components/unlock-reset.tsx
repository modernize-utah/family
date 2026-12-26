"use client";

import { useEffect, useState } from "react";

export function UnlockReset({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void fetch("/api/v1/secrets/lock", { method: "POST", credentials: "include" }).finally(() => {
      setReady(true);
    });
  }, []);

  if (!ready) {
    return null;
  }
  return children;
}
