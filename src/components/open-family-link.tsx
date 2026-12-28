import type { Family } from "@/server/family/types";

export function OpenFamilyLink({ family }: { family: Pick<Family, "id" | "slug" | "name"> }) {
  return <span>{family.name}</span>;
}
