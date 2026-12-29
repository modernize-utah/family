"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { GridLayout, verticalCompactor, type Layout } from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import { Pencil, Plus } from "lucide-react";
import { WidgetCatalog, WidgetSettingsDialog } from "@/components/dashboard/widget-dialogs";
import { WidgetFrame } from "@/components/dashboard/widget-frame";
import type { DashboardContext } from "@/components/dashboard/widget-kit";
import { Button } from "@/components/ui/button";
import { useDashboard, useSaveDashboard } from "@/hooks/use-dashboard";
import { useDefaultFamily } from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";
import { GRID_COLUMNS } from "@/lib/dashboard/define";
import { addWidget, clampSize, compact, MAX_WIDGETS, moveWidget, readingOrder, resizeWidget, type DashboardWidget } from "@/lib/dashboard/layout";
import { getWidget, type WidgetType } from "@/lib/dashboard/registry";
import { familyPath } from "@/lib/slug";

const STACK_BELOW = 720;
const GAP = 12;
const ROW = 48;
const WIDE_GRID = { cols: GRID_COLUMNS, rowHeight: ROW, margin: [GAP, GAP], containerPadding: [0, 0] } as const;
const STACKED_GRID = { ...WIDE_GRID, cols: 1 };
const WIDE_HANDLES = ["se"] as const;
const STACKED_HANDLES = ["s"] as const;

const pageClass = "h-full overflow-y-auto p-4 md:p-6";

function newId() {
  return `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function gridLayout(widgets: DashboardWidget[], stacked: boolean): Layout {
  let top = 0;
  return widgets.map((widget) => {
    const { min, max } = getWidget(widget.type).size;
    if (stacked) {
      const item = { i: widget.id, x: 0, y: top, w: 1, h: widget.h, minH: min.h, maxH: max.h };
      top += widget.h;
      return item;
    }
    return { i: widget.id, x: widget.x, y: widget.y, w: widget.w, h: widget.h, minW: min.w, maxW: max.w, minH: min.h, maxH: max.h };
  });
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) {
      return;
    }
    const measure = () => setWidth(node.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

export function DashboardPanel() {
  const family = useDefaultFamily();
  const me = useMe();
  const personId = (me.data?.proxy?.active ? me.data.proxy.actingPerson?.id : undefined) ?? me.data?.person.id ?? "";
  const familyId = family.data?.id ?? "";
  const dashboard = useDashboard(familyId, personId);

  if (family.isError || me.isError || (dashboard.isError && !dashboard.data)) {
    return <p className={`${pageClass} text-sm text-destructive`}>Your dashboard could not be loaded.</p>;
  }
  if (family.data === null) {
    return <p className={`${pageClass} text-sm text-muted-foreground`}>Join a family to use the dashboard.</p>;
  }
  if (!family.data || !personId || !dashboard.data) {
    return <p className={`${pageClass} text-sm text-muted-foreground`}>Loading dashboard…</p>;
  }
  return (
    <DashboardBoard
      key={`${familyId}:${personId}`}
      context={{ familyId, personId, familyPath: familyPath(family.data) }}
      familyName={family.data.name}
      saved={dashboard.data.widgets}
    />
  );
}

function DashboardBoard({ context, familyName, saved }: { context: DashboardContext; familyName: string; saved: DashboardWidget[] }) {
  const save = useSaveDashboard(context.familyId, context.personId);
  const [draft, setDraft] = useState<DashboardWidget[] | null>(null);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [settingsId, setSettingsId] = useState<string | null>(null);
  const { ref, width } = useWidth();
  const editing = draft !== null;
  const stacked = (width ?? 0) < STACK_BELOW;
  const widgets = useMemo(() => readingOrder(draft ?? saved), [draft, saved]);
  const configuring = draft?.find((widget) => widget.id === settingsId);

  useEffect(() => {
    if (!editing) {
      return;
    }
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [editing]);

  const layout = useMemo(() => gridLayout(widgets, stacked), [widgets, stacked]);

  const update = (change: (current: DashboardWidget[]) => DashboardWidget[]) =>
    setDraft((current) => (current ? change(current) : current));

  function commit(next: Layout) {
    const byId = new Map(next.map((item) => [item.i, item]));
    update((current) =>
      compact(
        current.map((widget) => {
          const item = byId.get(widget.id);
          if (!item) {
            return widget;
          }
          const definition = getWidget(widget.type);
          if (stacked) {
            return { ...widget, ...clampSize(definition, { w: widget.w, h: item.h }) };
          }
          const fitted = clampSize(definition, item);
          return { ...widget, ...fitted, x: Math.max(0, Math.min(item.x, GRID_COLUMNS - fitted.w)), y: Math.max(0, item.y) };
        }),
      ),
    );
  }

  function openSettings(id: string) {
    setDraft((current) => current ?? saved);
    setSettingsId(id);
  }

  function add(type: WidgetType) {
    update((current) => addWidget(current, type, newId()));
    setCatalogOpen(false);
  }

  function apply(next: DashboardWidget) {
    update((current) => {
      const changed = current.map((widget) => (widget.id === next.id ? { ...widget, title: next.title, settings: next.settings } : widget));
      const before = current.find((widget) => widget.id === next.id);
      return before && (before.w !== next.w || before.h !== next.h) ? resizeWidget(changed, next.id, next) : changed;
    });
    setSettingsId(null);
  }

  function finish() {
    if (draft) {
      save.mutate(draft, { onSuccess: () => setDraft(null) });
    }
  }

  function cancel() {
    save.reset();
    setDraft(null);
  }

  const full = widgets.length >= MAX_WIDGETS;

  return (
    <div className={pageClass}>
      <div className="sticky -top-4 z-10 -mx-4 -mt-4 mb-3 flex min-h-12 flex-wrap items-center justify-between gap-2 bg-background px-4 py-2 md:-top-6 md:-mx-6 md:-mt-6 md:px-6">
        <p className="text-sm text-muted-foreground">
          {editing
            ? stacked
              ? "Use the arrows to reorder widgets."
              : "Drag a widget by its header to move it, or drag its bottom-right corner to resize it."
            : familyName}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {editing ? (
            <>
              <Button type="button" variant="outline" disabled={full || save.isPending} onClick={() => setCatalogOpen(true)}>
                <Plus aria-hidden /> Add widget
              </Button>
              <Button type="button" variant="ghost" disabled={save.isPending} onClick={cancel}>
                Cancel
              </Button>
              <Button type="button" disabled={save.isPending} onClick={finish}>
                {save.isPending ? "Saving…" : "Save"}
              </Button>
            </>
          ) : (
            <Button type="button" variant="ghost" size="icon" aria-label="Edit dashboard" title="Edit dashboard" onClick={() => setDraft(saved)}>
              <Pencil aria-hidden />
            </Button>
          )}
        </div>
        {save.isError ? (
          <p role="alert" className="w-full text-sm text-destructive">
            Your changes were not saved. {save.error.message}
          </p>
        ) : null}
        {editing && full ? <p className="w-full text-sm text-muted-foreground">A dashboard holds up to {MAX_WIDGETS} widgets.</p> : null}
      </div>

      <div ref={ref} className="dashboard-grid">
        {widgets.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-4 py-16 text-center">
            <p className="text-sm text-muted-foreground">Your dashboard is empty.</p>
            <Button
              type="button"
              onClick={() => {
                setDraft((current) => current ?? saved);
                setCatalogOpen(true);
              }}
            >
              <Plus aria-hidden /> Add your first widget
            </Button>
          </div>
        ) : width ? (
          <GridLayout
            width={width}
            layout={layout}
            gridConfig={stacked ? STACKED_GRID : WIDE_GRID}
            compactor={verticalCompactor}
            dragConfig={{ enabled: editing && !stacked && !save.isPending, handle: ".widget-drag-handle" }}
            resizeConfig={{ enabled: editing && !save.isPending, handles: stacked ? STACKED_HANDLES : WIDE_HANDLES }}
            onDragStop={(next) => commit(next)}
            onResizeStop={(next) => commit(next)}
          >
            {widgets.map((widget, index) => (
              <div key={widget.id}>
                <WidgetFrame
                  widget={widget}
                  context={context}
                  editing={editing}
                  stacked={stacked}
                  canMoveUp={index > 0}
                  canMoveDown={index < widgets.length - 1}
                  onSettings={() => openSettings(widget.id)}
                  onRemove={() => update((current) => compact(current.filter((item) => item.id !== widget.id)))}
                  onMove={(direction) => update((current) => moveWidget(current, widget.id, direction))}
                />
              </div>
            ))}
          </GridLayout>
        ) : null}
      </div>

      <WidgetCatalog open={catalogOpen} onClose={() => setCatalogOpen(false)} onAdd={add} />
      {configuring ? (
        <WidgetSettingsDialog
          key={configuring.id}
          widget={configuring}
          context={context}
          stacked={stacked}
          onClose={() => setSettingsId(null)}
          onApply={apply}
        />
      ) : null}
    </div>
  );
}
