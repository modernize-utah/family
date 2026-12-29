"use client";

import Link from "next/link";
import { Component, Suspense, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, GripVertical, Settings, X } from "lucide-react";
import { appPage, PageIcon } from "@/components/app-pages";
import { widgetUi } from "@/components/dashboard/registry";
import { WidgetMessage, WidgetTitleContext, type DashboardContext } from "@/components/dashboard/widget-kit";
import { Button } from "@/components/ui/button";
import type { DashboardWidget } from "@/lib/dashboard/layout";
import { getWidget } from "@/lib/dashboard/registry";
import { cn } from "@/lib/utils";

export class WidgetBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <WidgetMessage error>This widget ran into a problem.</WidgetMessage> : this.props.children;
  }
}

export function WidgetFrame({
  widget,
  context,
  editing,
  stacked,
  canMoveUp,
  canMoveDown,
  onSettings,
  onRemove,
  onMove,
}: {
  widget: DashboardWidget;
  context: DashboardContext;
  editing: boolean;
  stacked: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onSettings: () => void;
  onRemove: () => void;
  onMove: (direction: -1 | 1) => void;
}) {
  const [autoTitle, setAutoTitle] = useState("");
  const { icon, page, Component: Content } = widgetUi(widget.type);
  const title = widget.title || autoTitle || getWidget(widget.type).name;

  return (
    <section
      aria-label={title}
      className={cn(
        "@container flex size-full min-w-0 flex-col overflow-hidden rounded-xl border bg-card text-sm text-card-foreground",
        editing ? "border-dashed border-foreground/30" : "border-border",
      )}
    >
      <header className={cn("flex h-11 shrink-0 items-center gap-1 px-3", editing && "bg-muted/60 pr-2")}>
        <div
          className={cn(
            "flex h-full min-w-0 flex-1 items-center gap-2",
            editing && !stacked && "widget-drag-handle cursor-grab touch-none select-none active:cursor-grabbing",
          )}
        >
          {editing && !stacked ? (
            <GripVertical className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          ) : (
            <PageIcon icon={icon} className="size-4 text-muted-foreground" />
          )}
          <h2 className="truncate font-medium">
            {page && !editing ? (
              <Link href={appPage(page).href(context.familyPath)} className="hover:underline">
                {title}
              </Link>
            ) : (
              title
            )}
          </h2>
        </div>
        {editing ? (
          <>
            {stacked ? (
              <>
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move ${title} up`} disabled={!canMoveUp} onClick={() => onMove(-1)}>
                  <ArrowUp aria-hidden />
                </Button>
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move ${title} down`} disabled={!canMoveDown} onClick={() => onMove(1)}>
                  <ArrowDown aria-hidden />
                </Button>
              </>
            ) : null}
            <Button type="button" size="icon-sm" variant="ghost" aria-label={`${title} settings`} onClick={onSettings}>
              <Settings aria-hidden />
            </Button>
            <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${title}`} onClick={onRemove}>
              <X aria-hidden />
            </Button>
          </>
        ) : null}
      </header>
      <div inert={editing} className={cn("flex min-h-0 flex-1 flex-col", editing && "mt-2 opacity-70")}>
        <WidgetTitleContext value={setAutoTitle}>
          <WidgetBoundary>
            <Suspense fallback={<WidgetMessage>Loading…</WidgetMessage>}>
              <Content {...context} settings={widget.settings} openSettings={onSettings} />
            </Suspense>
          </WidgetBoundary>
        </WidgetTitleContext>
      </div>
    </section>
  );
}
