export const IMPORT_MAX_PEOPLE = 200;
export const IMPORT_BATCH_SIZE = 10;
export const DRAFT_MAX_PEOPLE = 5000;
export const PRESELECT_MAX_PEOPLE = 25;
export const IMPORT_MAX_BYTES = 4 * 1024 * 1024;

export const CONTACT_NAME_MAX = 80;
export const CONTACT_PHONE_MAX = 40;

export const HOUSEHOLD_DESTINATIONS = ["spouse", "partner", "child", "son", "daughter"] as const;
export type HouseholdDestination = (typeof HOUSEHOLD_DESTINATIONS)[number];
export type ContactDestination = "directory" | HouseholdDestination;

export const DIRECTORY_GROUPS = ["parents", "children", "siblings", "in_laws", "grandparents", "grandchildren", "other"] as const;
export type DirectoryGroup = (typeof DIRECTORY_GROUPS)[number];

export type ImportSource =
  | "vcard"
  | "spreadsheet"
  | "gedcom"
  | "ai"
  | "device"
  | "google"
  | "microsoft"
  | "share"
  | "self-entry"
  | "assistant";

export const IMPORT_SOURCE_LABELS: Record<ImportSource, string> = {
  vcard: "Contact card",
  spreadsheet: "Spreadsheet",
  gedcom: "Family tree file",
  ai: "AI extraction",
  device: "Phone contacts",
  google: "Google Contacts",
  microsoft: "Microsoft contacts",
  share: "Shared from another app",
  "self-entry": "Self-entry form",
  assistant: "Assistant",
};

export const EXPORT_FORMATS = ["vcard", "csv", "gedcom"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const EXPORT_FILES: Record<ExportFormat, { extension: string; contentType: string; label: string }> = {
  vcard: { extension: "vcf", contentType: "text/vcard; charset=utf-8", label: "Contact card (.vcf)" },
  csv: { extension: "csv", contentType: "text/csv; charset=utf-8", label: "Spreadsheet (.csv)" },
  gedcom: { extension: "ged", contentType: "text/vnd.familysearch.gedcom; charset=utf-8", label: "Family tree (.ged)" },
};

export type ContactAddress = {
  label: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
};

/** Loose input that every source produces before normalization. */
export type RawContact = {
  ref?: string;
  fullName?: string;
  givenName?: string;
  middleName?: string;
  familyName?: string;
  preferredName?: string;
  suffix?: string;
  maidenName?: string;
  emails?: string[];
  phones?: string[];
  birthDate?: string;
  sex?: string;
  deceased?: boolean;
  notes?: string;
  relationship?: string;
  relatedTo?: string;
  relatedThrough?: string;
  groups?: string[];
  addresses?: Array<Partial<ContactAddress>>;
};

export type ContactDetails = {
  givenName: string;
  middleName: string;
  familyName: string;
  preferredName: string;
  suffix: string;
  maidenName: string;
  email: string;
  altEmail: string;
  phone: string;
  birthDate: string;
  sex: "" | "Male" | "Female";
  deceased: boolean;
  notes: string;
  /** How this person relates to the household member in `relatedTo`, such as Aunt. */
  relationship: string;
  /** Household member this person is related to. A name or person id; empty means the importer. */
  relatedTo: string;
  /** The connecting relative, such as Sister. */
  relatedThrough: string;
  addresses: ContactAddress[];
};

export type DraftContact = ContactDetails & {
  key: string;
  groups: string[];
  dropped: string[];
  submissionId?: string;
};

export type TreeLinkType = "parent_child" | "couple";
export type TreeLinkSubtype = "biological" | "adoptive" | "step" | "guardian" | "married" | "partnered";
/** For parent_child, `from` is the parent. */
export type TreeLink = { from: string; to: string; type: TreeLinkType; subtype?: TreeLinkSubtype };

export type MatchReason = "email" | "phone" | "name-birthdate" | "name";
export type ContactMatch = {
  personId: string;
  name: string;
  reason: MatchReason;
  household: boolean;
  canFill: boolean;
};

/** An earlier entry in the same import that looks like the same person. */
export type RepeatMatch = { key: string; name: string; reason: MatchReason };

/** The current details of a matched person, limited to what the importer may see. */
export type MatchedPerson = {
  personId: string;
  name: string;
  household: boolean;
  /** Whether notes, relationship, and deceased status are stored for this person. */
  directory: boolean;
  canMerge: boolean;
  self: boolean;
  details: ContactDetails;
  /** Relationships already recorded, by household member. */
  relationships: Record<string, string>;
  /** Connecting relatives already recorded, by household member. */
  relatedThroughs: Record<string, string>;
};

/** "merge" saves exactly the fields given in `details` onto the matched person. */
export type ImportAction = "add" | "fill" | "merge" | "skip";

export type ImportRow = {
  key: string;
  action: ImportAction;
  destination: ContactDestination;
  matchPersonId?: string;
  /** With "skip": this entry was merged into another entry of the same import. */
  mergedIntoKey?: string;
  sendInvite?: boolean;
  details?: Partial<ContactDetails>;
};

export type ImportResult = {
  key: string;
  status: "added" | "updated" | "skipped" | "failed";
  personId?: string;
  merged?: boolean;
  message?: string;
};

export type SheetData = { name: string; rows: string[][] };

export type DraftView = {
  id: string;
  source: ImportSource;
  expiresAt: string;
  contacts: Array<
    DraftContact & {
      match: ContactMatch | null;
      /** Every possible duplicate, strongest first. The first is `match`. */
      matches: ContactMatch[];
      repeatOf: RepeatMatch | null;
      result: ImportResult | null;
    }
  >;
  matchedPeople: Record<string, MatchedPerson>;
  links: TreeLink[];
  /** Set while a spreadsheet still needs its columns confirmed. */
  sheet: { sheets: string[]; index: number; headers: string[]; sample: string[][]; mapping: string[]; rowCount: number } | null;
  /** Shared free text waiting for the editor to approve AI extraction. */
  pendingText: string;
  warnings: string[];
  reviewPath: string;
};

export type ExportPerson = ContactDetails & { id: string; displayName: string };

export type TransferStatus = {
  canManage: boolean;
  personId: string;
  ai: boolean;
  google: boolean;
  microsoft: boolean;
  drafts: Array<{ id: string; source: ImportSource; createdAt: string }>;
};

export type EntryLink = {
  id: string;
  label: string;
  maxSubmissions: number;
  submissionCount: number;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
};

export type EntrySubmission = { id: string; linkLabel: string; createdAt: string; contact: ContactDetails };
