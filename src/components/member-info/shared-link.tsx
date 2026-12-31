"use client";

import Link from "next/link";
import { useSharedWithMe } from "@/hooks/use-member-info";

export function SharedLink() {
  const shared = useSharedWithMe();
  if (!shared.data?.length) return null;
  return (
    <Link href="/shared" className="text-sm text-primary hover:underline">
      You are an emergency contact. See what has been shared with you.
    </Link>
  );
}
