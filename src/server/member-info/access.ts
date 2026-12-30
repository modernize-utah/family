import type { Visibility } from "@/server/privacy/constants";

/** What the viewer is in relation to one person. Mirrors the SQL helpers in the member_info migration. */
export type InfoContext = {
  viewerId: string;
  viewerFamilyId: string | null;
  viewerIsChild: boolean;
  viewerIsManager: boolean;
  subjectId: string;
  subjectFamilyId: string | null;
  subjectIsChild: boolean;
  extended: boolean;
  emergencyContact: boolean;
};

export type AccessFields = {
  personId: string;
  familyId: string | null;
  visibility: Visibility;
  managedByFamily: boolean;
  memberCanEdit: boolean;
  createdByPersonId: string;
  hasSecrets: boolean;
  /** Whether a lock on this entry is still in force. */
  locked: boolean;
};

const sameFamily = (c: InfoContext) => c.subjectFamilyId !== null && c.subjectFamilyId === c.viewerFamilyId;
const isSelf = (c: InfoContext) => c.viewerId === c.subjectId;

export function canAddInfo(c: InfoContext): boolean {
  return isSelf(c) || managesInfoFor(c);
}

export function managesInfoFor(c: InfoContext): boolean {
  return !isSelf(c) && sameFamily(c) && c.viewerIsManager;
}

export function canManageEntry(c: InfoContext, e: AccessFields): boolean {
  if (e.personId !== c.subjectId || !managesInfoFor(c)) return false;
  return c.subjectIsChild || (e.managedByFamily && e.createdByPersonId === c.viewerId && e.familyId === c.subjectFamilyId);
}

export function canEditEntry(c: InfoContext, e: AccessFields): boolean {
  if (e.personId !== c.subjectId) return false;
  return isSelf(c) ? !e.locked : canManageEntry(c, e);
}

export function canViewEntry(c: InfoContext, e: AccessFields): boolean {
  if (e.personId !== c.subjectId) return false;
  if (isSelf(c) || canManageEntry(c, e)) return true;
  if (e.visibility === "private" || c.subjectFamilyId === null) return false;
  if (e.visibility === "public" && e.hasSecrets) return false;
  if (sameFamily(c) || c.emergencyContact) return true;
  return (e.visibility === "extended" || e.visibility === "public") && c.extended;
}

export function canShareInfo(c: InfoContext): boolean {
  return !c.viewerIsChild && canAddInfo(c);
}
