"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

export function MessagesInbox() {
  return (
    <div className="flex h-full flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <h2 className="text-lg font-semibold">Family messages</h2>
      <p className="max-w-sm text-sm text-muted-foreground">
        Pick a channel or direct message, or start a new thread with your immediate or extended family.
      </p>
      <Button asChild>
        <Link href="/messages/new">New message</Link>
      </Button>
    </div>
  );
}
