"use client";

import { useEffect, useMemo, useState } from "react";
import { localDateKey, parseDateKey } from "@/lib/calendar-view";

/** The current time, refreshed on an interval. */
export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** Local midnight today. The value only changes when the date does. */
export function useToday() {
  const key = localDateKey(useNow());
  return useMemo(() => parseDateKey(key)!, [key]);
}
