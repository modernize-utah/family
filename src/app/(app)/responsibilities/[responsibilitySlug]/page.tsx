import { Suspense } from "react";
import { TurnsPanel } from "@/components/turns-panel";

export const instant = false;

export default async function ResponsibilityPage({
  params,
}: {
  params: Promise<{ responsibilitySlug: string }>;
}) {
  const { responsibilitySlug } = await params;
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading responsibilities…</p>}>
      <TurnsPanel view="responsibilities" turnSlug={responsibilitySlug} />
    </Suspense>
  );
}
