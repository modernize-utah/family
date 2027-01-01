"use client";

import { usePathname } from "next/navigation";
import { MessagesSidebar } from "@/components/messages-sidebar";
import { usePanelCollapsed } from "@/hooks/use-panel-collapsed";
import { cn } from "@/lib/utils";

export function MessagesShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const showListOnMobile = pathname === "/messages";
  const [collapsed] = usePanelCollapsed("Messages");

  return (
    <div className="flex h-full min-h-0 overflow-hidden bg-sidebar bg-list-panel">
      <div className={cn("h-full w-full md:block md:shrink-0", collapsed ? "md:w-12" : "md:w-64", showListOnMobile ? "block" : "hidden")}>
        <MessagesSidebar />
      </div>
      <div className={cn("min-h-0 min-w-0 flex-1 bg-background", showListOnMobile ? "hidden md:flex" : "flex")}>{children}</div>
    </div>
  );
}
