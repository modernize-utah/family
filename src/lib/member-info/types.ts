import type { InfoDefinition } from "@/lib/member-info/dsl";
import type { InfoContact, InfoValues } from "@/lib/member-info/values";
import type { Visibility } from "@/server/privacy/constants";

export const INFO_NAME_MAX = 120;
export const INFO_DESCRIPTION_MAX = 4000;
export const INFO_MAX_ENTRIES = 300;
export const INFO_MAX_FAMILY_TYPES = 100;
export const SHARE_DEFAULT_DAYS = 7;
export const SHARE_MAX_DAYS = 90;
export const SHARE_MAX_ITEMS = 200;
export const SHARE_CODE_MIN = 6;

export type InfoType = {
  key: string;
  source: "global" | "family";
  familyId: string | null;
  archived: boolean;
  latestVersion: number;
  /** Every published version, oldest first. */
  versions: InfoDefinition[];
};

export type InfoEntry = {
  id: string;
  lineageId: string;
  personId: string;
  typeKey: string;
  schemaVersion: number;
  latestVersion: number;
  definition: InfoDefinition;
  name: string;
  description: string;
  website: string;
  contact: InfoContact;
  hasImage: boolean;
  imageSecure: boolean;
  imageUrl: string | null;
  values: InfoValues;
  /** Keys of secure fields that hold a value. The values themselves need a reveal. */
  secureFields: string[];
  /** Names for member and entry references the viewer may see. */
  references: Record<string, string>;
  visibility: Visibility;
  managedByFamily: boolean;
  memberCanEdit: boolean;
  canEdit: boolean;
  canManage: boolean;
  deprecatedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type InfoEntryInput = {
  personId?: string;
  typeKey?: string;
  schemaVersion?: number;
  name?: string;
  description?: string;
  website?: string;
  contact?: Partial<InfoContact>;
  values?: Record<string, unknown>;
  visibility?: Visibility;
  memberCanEdit?: boolean;
};

export type InfoPerson = { personId: string; name: string };

export type InfoList = {
  personId: string;
  entries: InfoEntry[];
  canAdd: boolean;
  /** The viewer adds entries for this person as a family manager. */
  canManage: boolean;
  canShare: boolean;
  members: InfoPerson[];
};

export type InfoShare = {
  id: string;
  label: string;
  createdByPersonId: string;
  expiresAt: string;
  revokedAt: string | null;
  lastViewedAt: string | null;
  includeSecure: boolean;
  items: Array<{ lineageId: string; personId: string }>;
  createdAt: string;
};

export type InfoShareInput = {
  label: string;
  lineageIds: string[];
  expiresInDays?: number;
  includeSecure?: boolean;
  accessCode?: string;
};

export type SharedInfoGroup = { personId: string; name: string; familyName?: string; entries: InfoEntry[] };

export type SharedInfoView = {
  label: string;
  expiresAt: string;
  includeSecure: boolean;
  groups: SharedInfoGroup[];
};

export type RevealedInfo = { values: InfoValues; image: string | null };
