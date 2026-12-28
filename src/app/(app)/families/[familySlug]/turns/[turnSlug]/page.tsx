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

export default async function FamilyTurnPage({
  params,
  searchParams,
}: {
  params: Promise<{ familySlug: string; turnSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { turnSlug } = await params;
  redirect(`/turns/${turnSlug}${searchSuffix(await searchParams)}`);
}
