"use client";

import { INTEREST_KIND_LABELS, interestLevelLabel, type Interest, type InterestKind } from "@/lib/interests";

function InterestCard({ interest, onOpen }: { interest: Interest; onOpen?: (interest: Interest) => void }) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium">{interest.name}</p>
        <p className="shrink-0 text-sm text-muted-foreground">
          {interest.level}/5 · {interestLevelLabel(interest.kind, interest.level)}
        </p>
      </div>
      {interest.description ? <p className="text-sm text-muted-foreground">{interest.description}</p> : null}
    </>
  );
  if (!onOpen) {
    return <div className="flex flex-col gap-1 rounded-lg border p-3">{body}</div>;
  }
  return (
    <button type="button" className="flex flex-col gap-1 rounded-lg border p-3 text-left hover:bg-muted/50" onClick={() => onOpen(interest)}>
      {body}
    </button>
  );
}

function InterestGroup({
  kind,
  interests,
  onOpen,
  emptyText,
}: {
  kind: InterestKind;
  interests: Interest[];
  onOpen?: (interest: Interest) => void;
  emptyText: string;
}) {
  const items = interests.filter((interest) => interest.kind === kind);
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{INTEREST_KIND_LABELS[kind]}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {items.map((interest) => (
            <InterestCard key={interest.id} interest={interest} onOpen={onOpen} />
          ))}
        </div>
      )}
    </section>
  );
}

export function InterestsGrid({
  interests,
  onOpen,
  emptyInterested = "No interests added yet.",
  emptyNotInterested = "No not-interested entries yet.",
}: {
  interests: Interest[];
  onOpen?: (interest: Interest) => void;
  emptyInterested?: string;
  emptyNotInterested?: string;
}) {
  return (
    <div className="flex flex-col gap-6">
      <InterestGroup kind="interested" interests={interests} onOpen={onOpen} emptyText={emptyInterested} />
      <InterestGroup kind="not_interested" interests={interests} onOpen={onOpen} emptyText={emptyNotInterested} />
    </div>
  );
}

/** Read-only interests for another person's profile or a public profile. */
export function InterestsList({ interests }: { interests: Interest[] }) {
  if (interests.length === 0) {
    return null;
  }
  return <InterestsGrid interests={interests} emptyInterested="None listed." emptyNotInterested="None listed." />;
}
