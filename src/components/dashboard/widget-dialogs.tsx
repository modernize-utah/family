"use client";

import { Suspense, useState, type FormEvent } from "react";
import { Minus, Plus } from "lucide-react";
import { PageIcon } from "@/components/app-pages";
import { widgetUi } from "@/components/dashboard/registry";
import { WidgetBoundary } from "@/components/dashboard/widget-frame";
import { Field, type DashboardContext } from "@/components/dashboard/widget-kit";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { MAX_TITLE_LENGTH, type DashboardWidget } from "@/lib/dashboard/layout";
import { getWidget, WIDGETS, type WidgetType } from "@/lib/dashboard/registry";

export function WidgetCatalog({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (type: WidgetType) => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add a widget</DialogTitle>
          <DialogDescription>You can add the same widget more than once.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {(["Family", "Tools"] as const).map((category) => (
            <section key={category} className="flex flex-col gap-2">
              <h3 className="text-sm font-medium text-muted-foreground">{category}</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {WIDGETS.filter((widget) => widget.category === category).map((widget) => (
                  <button
                    key={widget.type}
                    type="button"
                    onClick={() => onAdd(widget.type)}
                    className="flex items-start gap-3 rounded-lg border border-border p-3 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <PageIcon icon={widgetUi(widget.type).icon} className="mt-0.5" />
                    <span>
                      <span className="block text-sm font-medium">{widget.name}</span>
                      <span className="block text-xs text-muted-foreground">{widget.description}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex items-center gap-2">
        <Button type="button" size="icon-sm" variant="outline" aria-label={`Decrease ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)}>
          <Minus aria-hidden />
        </Button>
        <output className="w-6 text-center text-sm tabular-nums">{value}</output>
        <Button type="button" size="icon-sm" variant="outline" aria-label={`Increase ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)}>
          <Plus aria-hidden />
        </Button>
      </div>
    </div>
  );
}

export function WidgetSettingsDialog({
  widget,
  context,
  stacked,
  onClose,
  onApply,
}: {
  widget: DashboardWidget;
  context: DashboardContext;
  stacked: boolean;
  onClose: () => void;
  onApply: (widget: DashboardWidget) => void;
}) {
  const [draft, setDraft] = useState(widget);
  const definition = getWidget(widget.type);
  const { Settings } = widgetUi(widget.type);
  const { min, max } = definition.size;

  function submit(event: FormEvent) {
    event.preventDefault();
    onApply({ ...draft, title: draft.title.trim() });
  }

  return (
    <Dialog open onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{definition.name} settings</DialogTitle>
          <DialogDescription>{definition.description}</DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <Field label="Title">
            {(id) => (
              <Input
                id={id}
                value={draft.title}
                maxLength={MAX_TITLE_LENGTH}
                placeholder={definition.name}
                onChange={(event) => setDraft({ ...draft, title: event.target.value })}
              />
            )}
          </Field>
          <WidgetBoundary>
            <Suspense fallback={<p className="text-sm text-muted-foreground">Loading settings…</p>}>
              <Settings
                {...context}
                settings={draft.settings}
                onChange={(patch) => setDraft((current) => ({ ...current, settings: { ...current.settings, ...patch } }))}
              />
            </Suspense>
          </WidgetBoundary>
          <div className="flex flex-wrap gap-8 border-t border-border pt-4">
            {stacked ? null : (
              <Stepper label="Width" value={draft.w} min={min.w} max={max.w} onChange={(w) => setDraft({ ...draft, w })} />
            )}
            <Stepper label="Height" value={draft.h} min={min.h} max={max.h} onChange={(h) => setDraft({ ...draft, h })} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Apply</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
