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

export type MoveRelativeInput = {
  personId: string;
  targetPersonId: string;
  relation: AddRelativeRelation;
  otherParentId?: string;
};

export type PedigreeTombstones = {
  personIds?: string[];
  linkKeys?: string[];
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

export type ChildDot = {
  personId: string;
  x: number;
  y: number;
  sex: string | null;
};

export type ChildBar = {
  id: string;
  x1: number;
  x2: number;
  y: number;
  parents: Array<{ personId: string; x: number; y: number }>;
  dots: ChildDot[];
};

export type PedigreeLayout = {
  mode: PedigreeLayoutMode;
  width: number;
  height: number;
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  childBars: ChildBar[];
  ancestorToggles: Array<{ personId: string; x: number; y: number; collapsed: boolean }>;
  descendantToggles: Array<{ coupleId: string; x: number; y: number; collapsed: boolean }>;
};
