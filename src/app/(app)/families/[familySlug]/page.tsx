import { redirect } from "next/navigation";

export const instant = false;

export default async function FamilyPage({ params }: { params: Promise<{ familySlug: string }> }) {
  const { familySlug } = await params;
  redirect(`/families/${familySlug}/members`);
}
