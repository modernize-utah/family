import { Suspense } from "react";
import { IntegrationsPanel } from "@/components/integrations-panel";

export const instant = false;

export default function SettingsIntegrationsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading integrations…</p>}>
      <IntegrationsPanel />
    </Suspense>
  );
}
