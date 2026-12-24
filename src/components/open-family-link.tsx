"use client";

import { useRouter } from "next/navigation";
import { useFamilies, useSetDefaultFamily } from "@/hooks/use-families";
import { familyPath } from "@/lib/slug";
import type { Family } from "@/server/family/types";

export function OpenFamilyLink({ family }: { family: Pick<Family, "id" | "slug" | "name"> }) {
  const families = useFamilies();
  const setDefault = useSetDefaultFamily();
  const router = useRouter();
  const belongs = families.data?.some((item) => item.id === family.id || item.slug === family.slug);

  if (!belongs) {
    return <span>{family.name}</span>;
  }

  return (
    <button
      type="button"
      className="text-left hover:underline"
      disabled={setDefault.isPending}
      onClick={() => {
        void setDefault.mutateAsync(family.id).then((result) => {
          router.push(familyPath(result.family));
        });
      }}
    >
      {family.name}
    </button>
  );
}
