"use client";

import { milestoneAttachmentUrl, milestoneTypeLabel, publicMilestoneAttachmentUrl, type Milestone } from "@/lib/milestones";

export function formatMilestoneDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) {
    return value;
  }
  return new Date(year, month - 1, day).toLocaleDateString();
}

function MilestoneCard({
  milestone,
  onOpen,
}: {
  milestone: Milestone;
  onOpen?: (milestone: Milestone) => void;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium">{milestone.name}</p>
        <p className="shrink-0 text-sm text-muted-foreground">{formatMilestoneDate(milestone.date)}</p>
      </div>
      <p className="text-sm text-muted-foreground">{milestoneTypeLabel(milestone)}</p>
      <p className="text-sm text-muted-foreground">{milestone.location}</p>
    </>
  );
  if (!onOpen) {
    return <div className="flex flex-col gap-1 rounded-lg border p-3">{body}</div>;
  }
  return (
    <button type="button" className="flex flex-col gap-1 rounded-lg border p-3 text-left hover:bg-muted/50" onClick={() => onOpen(milestone)}>
      {body}
    </button>
  );
}

export function MilestonesGrid({
  milestones,
  onOpen,
  emptyText = "No milestones yet.",
}: {
  milestones: Milestone[];
  onOpen?: (milestone: Milestone) => void;
  emptyText?: string;
}) {
  if (milestones.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyText}</p>;
  }
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {milestones.map((milestone) => (
        <li key={milestone.id}>
          <MilestoneCard milestone={milestone} onOpen={onOpen} />
        </li>
      ))}
    </ul>
  );
}

export function MilestoneAttachments({
  milestone,
  slug,
}: {
  milestone: Milestone;
  slug?: string;
}) {
  if (milestone.attachments.length === 0) {
    return null;
  }
  return (
    <ul className="flex flex-col gap-2">
      {milestone.attachments.map((attachment) => {
        const href = slug
          ? publicMilestoneAttachmentUrl(slug, milestone.id, attachment.id)
          : milestoneAttachmentUrl(milestone.id, attachment.id);
        const image = attachment.mediaType.startsWith("image/");
        return (
          <li key={attachment.id}>
            <a href={href} className="text-sm underline" target="_blank" rel="noreferrer">
              {attachment.filename}
            </a>
            {image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={href} alt="" className="mt-1 max-h-40 rounded-md object-contain" />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function MilestonesList({ milestones, slug }: { milestones: Milestone[]; slug?: string }) {
  return (
    <div className="flex flex-col gap-3">
      <MilestonesGrid milestones={milestones} />
      {milestones.map((milestone) =>
        milestone.attachments.length > 0 ? (
          <div key={`${milestone.id}-files`} className="flex flex-col gap-1">
            <p className="text-sm font-medium">{milestone.name}</p>
            <MilestoneAttachments milestone={milestone} slug={slug} />
          </div>
        ) : null,
      )}
    </div>
  );
}
