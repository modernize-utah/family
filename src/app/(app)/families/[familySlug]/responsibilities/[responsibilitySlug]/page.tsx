import { redirect } from "next/navigation";

export const instant = false;

function searchSuffix(searchParams: Record<string, string | string[] | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (typeof value === "string") {
      search.set(key, value);
    }
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

export default async function FamilyResponsibilityPage({
  params,
  searchParams,
}: {
  params: Promise<{ familySlug: string; responsibilitySlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { responsibilitySlug } = await params;
  redirect(`/responsibilities/${responsibilitySlug}${searchSuffix(await searchParams)}`);
}
