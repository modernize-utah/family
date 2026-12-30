import { UnlockResetGate } from "@/components/unlock-reset";

export default function GatedLayout({ children }: { children: React.ReactNode }) {
  return <UnlockResetGate>{children}</UnlockResetGate>;
}
