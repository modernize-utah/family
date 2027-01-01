import type { DirectoryGroup, TreeLink } from "@/lib/contacts/types";

export type PedigreeLayoutMode = "portrait" | "landscape" | "fan";

export type PedigreePerson = {
  personId: string;
  givenName: string;
  middleName?: string;
  familyName: string;
  suffix?: string;
  maidenName?: string;
  preferredName?: string;
  familyTitle?: string;
  displayName: string;
  sex: string | null;
  birthDate: string | null;
  living: boolean;
  image: string | null;
  profileColor: string | null;
  household: boolean;
  relation: string;
  relationGroup: DirectoryGroup;
};

export type PedigreeView = {
  familyId: string;
  rootPersonId: string;
  canEdit: boolean;
  people: PedigreePerson[];
  links: TreeLink[];
  unplacedPersonIds: string[];
};

export type PedigreeRelation = {
  fromPersonId: string;
  toPersonId: string;
  label: string;
  group: DirectoryGroup;
};

export type AddRelativeRelation = "parent" | "spouse" | "child" | "sibling";
export type AddRelativeDestination = "directory" | "spouse" | "partner" | "child" | "son" | "daughter";

export type AddRelativeInput = {
  targetPersonId: string;
  relation: AddRelativeRelation;
  personId?: string;
  destination?: AddRelativeDestination;
  givenName?: string;
  familyName?: string;
  middleName?: string;
  suffix?: string;
  maidenName?: string;
  sex?: string | null;
  birthDate?: string | null;
  living?: boolean;
  parentRole?: "father" | "mother" | "parent";
  otherParentId?: string;
};

export type LinkExistingInput = {
  fromPersonId: string;
  toPersonId: string;
  type: TreeLink["type"];
  subtype?: TreeLink["subtype"];
};

export type CollapseState = {
  ancestors: string[];
  descendants: string[];
};

export type LayoutNode = {
  id: string;
  kind: "person" | "add";
  personId?: string;
  slot?: AddRelativeRelation;
  targetPersonId?: string;
  parentRole?: "father" | "mother" | "parent";
  label?: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type LayoutEdge = {
  id: string;
  points: Array<{ x: number; y: number }>;
};

export type PedigreeLayout = {
  mode: PedigreeLayoutMode;
  width: number;
  height: number;
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  ancestorToggles: Array<{ personId: string; x: number; y: number; collapsed: boolean }>;
  descendantToggles: Array<{ coupleId: string; x: number; y: number; collapsed: boolean }>;
};
