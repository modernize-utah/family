import { Suspense } from "react";
import { TurnsPanel } from "@/components/turns-panel";

export const instant = false;

export default async function TurnPage({ params }: { params: Promise<{ turnSlug: string }> }) {
  const { turnSlug } = await params;
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading turns…</p>}>
      <TurnsPanel turnSlug={turnSlug} />
    </Suspense>
  );
}
