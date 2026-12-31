import type { Metadata } from "next";
import { FitwordPlay } from "@/components/fitword-play";

export const instant = false;

export const metadata: Metadata = {
  title: "Fitword",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function FitwordPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <FitwordPlay code={code} />;
}
