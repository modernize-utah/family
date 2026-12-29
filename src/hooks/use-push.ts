"use client";

import { useEffect, useSyncExternalStore } from "react";
import { getPushState, getServerPushState, loadPushState, subscribePushState } from "@/lib/push-client";

export function usePush() {
  const state = useSyncExternalStore(subscribePushState, getPushState, getServerPushState);
  useEffect(() => {
    void loadPushState();
  }, []);
  return state;
}
