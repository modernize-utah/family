"use client";

import { Badge } from "@/components/ui/badge";
import { useFamilyMembers } from "@/hooks/use-families";
import { parseDateKey } from "@/lib/calendar-view";
import { STATUS_LABELS, type ResponsibilityStatus } from "@/lib/responsibility-status";
import { canManageFamilyMembers } from "@/server/family/constants";

export function StatusBadge({ status }: { status: ResponsibilityStatus }) {
  const variant = status === "overdue" ? "destructive" : status === "ready" ? "default" : status === "todo" ? "outline" : "secondary";
  return <Badge variant={variant}>{STATUS_LABELS[status]}</Badge>;
}

export function shortDay(key: string) {
  return parseDateKey(key)?.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) ?? key;
}

export function useCanHelp(familyId: string, personId: string) {
  const member = useFamilyMembers(familyId).data?.find((item) => item.personId === personId);
  return Boolean(member && canManageFamilyMembers(member));
}
