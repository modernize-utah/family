import { PersonCard } from "@/components/person-card";

export const instant = false;

export default async function PersonPage({ params }: { params: Promise<{ personId: string }> }) {
  const { personId } = await params;
  return <PersonCard personId={personId} />;
}
