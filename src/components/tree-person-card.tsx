"use client";

import { PersonAvatar } from "@/components/person-avatar";
import { isLocalPersonId } from "@/lib/pedigree/graph";
import type { PedigreePerson } from "@/lib/pedigree/types";
import { cn } from "@/lib/utils";
import { canonicalGender } from "@/server/family/person-fields";

export function TreePersonCard({
  person,
  selected,
  onSelect,
}: {
  person: PedigreePerson;
  selected?: boolean;
  onSelect: () => void;
}) {
  const given = person.givenName || person.displayName;
  const surname = person.familyName;
  const gender = canonicalGender(person.sex);
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "flex h-full w-full flex-col items-center justify-center gap-1 rounded-md border bg-card px-1 py-1.5 text-center shadow-sm",
        selected ? "border-primary ring-2 ring-primary/30" : "border-border",
        !person.living && "opacity-70",
      )}
    >
      <span className="relative">
        <PersonAvatar name={person.displayName} image={person.image} color={person.profileColor} className="size-10" borderWidth={2} />
        <span
          aria-hidden
          className={cn(
            "absolute -top-0.5 -right-0.5 size-2.5 rounded-full border border-background",
            gender === "Male" ? "bg-sky-500" : gender === "Female" ? "bg-pink-500" : "bg-muted-foreground",
          )}
        />
      </span>
      <span className="w-full truncate text-[11px] leading-tight font-medium">{given}</span>
      <span className="w-full truncate text-[10px] leading-tight text-muted-foreground">{surname || "\u00a0"}</span>
      {isLocalPersonId(person.personId) ? <span className="text-[10px] text-muted-foreground">Saving…</span> : null}
    </button>
  );
}
