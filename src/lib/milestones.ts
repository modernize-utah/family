import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENTS_MAX_TOTAL_BYTES,
  ATTACHMENTS_PER_MESSAGE,
} from "@/lib/agent-attachments";
import { LABEL_MAX, LONG_VALUE_MAX, isVisibility, type Visibility } from "@/server/privacy/constants";

export const MILESTONE_TYPES = [
  "blessing",
  "christening",
  "baptism",
  "ordination",
  "marriage",
  "graduation",
  "event",
  "other",
] as const;
export type MilestoneType = (typeof MILESTONE_TYPES)[number];

export const MILESTONE_TYPE_LABELS: Record<MilestoneType, string> = {
  blessing: "Blessing",
  christening: "Christening",
  baptism: "Baptism",
  ordination: "Ordination",
  marriage: "Marriage",
  graduation: "Graduation",
  event: "Event",
  other: "Other",
};

export const MILESTONE_DETAIL_LABELS: Partial<Record<MilestoneType, string>> = {
  ordination: "Office",
  graduation: "Level",
  event: "Category",
  other: "Label",
};

export const MILESTONE_NAME_MAX = LABEL_MAX;
export const MILESTONE_LOCATION_MAX = LABEL_MAX;
export const MILESTONE_DETAIL_MAX = LABEL_MAX;
export const MILESTONE_DESCRIPTION_MAX = LONG_VALUE_MAX;
export const MILESTONE_MAX_PER_PERSON = 100;
export const MILESTONE_ATTACHMENTS_PER_ITEM = ATTACHMENTS_PER_MESSAGE;
export const MILESTONE_ATTACHMENT_MAX_BYTES = ATTACHMENT_MAX_BYTES;
export const MILESTONE_ATTACHMENTS_MAX_TOTAL_BYTES = ATTACHMENTS_MAX_TOTAL_BYTES;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export type MilestoneAttachment = {
  id: string;
  filename: string;
  mediaType: string;
  size: number;
  width: number | null;
  height: number | null;
};

export type Milestone = {
  id: string;
  personId: string;
  name: string;
  type: MilestoneType;
  detail: string;
  description: string;
  location: string;
  date: string;
  visibility: Visibility;
  attachments: MilestoneAttachment[];
  createdAt: string;
  updatedAt: string;
};

export type MilestoneInput = {
  name: string;
  type: string;
  detail?: string;
  description: string;
  location: string;
  date: string;
  visibility?: string;
  personId?: string;
};

export type MilestoneDraft = {
  name: string;
  type: MilestoneType;
  detail: string;
  description: string;
  location: string;
  date: string;
  visibility: Visibility;
};

export class MilestoneInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MilestoneInputError";
  }
}

export function isMilestoneType(value: string): value is MilestoneType {
  return (MILESTONE_TYPES as readonly string[]).includes(value);
}

export function milestoneNeedsDetail(type: MilestoneType): boolean {
  return Boolean(MILESTONE_DETAIL_LABELS[type]);
}

export function milestoneTypeLabel(milestone: Pick<Milestone, "type" | "detail">): string {
  const label = MILESTONE_TYPE_LABELS[milestone.type];
  return milestone.detail ? `${label} · ${milestone.detail}` : label;
}

function text(value: unknown, label: string): string {
  if (value === undefined || value === null) {
    return "";
  }
  if (typeof value !== "string") {
    throw new MilestoneInputError(`${label} must be text`);
  }
  return value.replace(/\u0000/g, "").trim();
}

function required(value: unknown, label: string, max: number): string {
  const next = text(value, label);
  if (!next) {
    throw new MilestoneInputError(`${label} is required`);
  }
  if (next.length > max) {
    throw new MilestoneInputError(`${label} must be ${max} characters or fewer`);
  }
  return next;
}

function isDateOnly(value: string): boolean {
  if (!DATE_ONLY.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function normalizeMilestone(input: MilestoneInput): MilestoneDraft {
  const name = required(input.name, "Name", MILESTONE_NAME_MAX);
  const type = input.type;
  if (typeof type !== "string" || !isMilestoneType(type)) {
    throw new MilestoneInputError("Type must be blessing, christening, baptism, ordination, marriage, graduation, event, or other");
  }
  const detailLabel = MILESTONE_DETAIL_LABELS[type];
  const detail = detailLabel ? required(input.detail, detailLabel, MILESTONE_DETAIL_MAX) : "";
  const description = required(input.description, "Description", MILESTONE_DESCRIPTION_MAX);
  const location = required(input.location, "Location", MILESTONE_LOCATION_MAX);
  const date = text(input.date, "Date");
  if (!date) {
    throw new MilestoneInputError("Date is required");
  }
  if (!isDateOnly(date)) {
    throw new MilestoneInputError("Date must be a calendar day as YYYY-MM-DD");
  }
  const visibility = input.visibility ?? "immediate";
  if (typeof visibility !== "string" || !isVisibility(visibility)) {
    throw new MilestoneInputError("Visibility must be public, immediate, extended, or private");
  }
  return { name, type, detail, description, location, date, visibility };
}

export function milestoneAttachmentUrl(milestoneId: string, attachmentId: string): string {
  return `/api/v1/profile/milestones/${milestoneId}/attachments/${attachmentId}`;
}

export function publicMilestoneAttachmentUrl(slug: string, milestoneId: string, attachmentId: string): string {
  return `/api/public/profiles/${slug}/milestones/${milestoneId}/attachments/${attachmentId}`;
}
