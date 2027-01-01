"use client";

import { HomeIcon, MaximizeIcon, MinusIcon, PlusIcon, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { AddRelativeModal } from "@/components/add-relative-modal";
import { ConfirmTreeActionModal } from "@/components/confirm-tree-action-modal";
import { MoveTreeMemberModal } from "@/components/move-tree-member-modal";
import { TreeMemberPanel } from "@/components/tree-member-panel";
import { TreePersonCard } from "@/components/tree-person-card";
import { Button } from "@/components/ui/button";
import { useMe } from "@/hooks/use-me";
import { emitPanelCollapse } from "@/hooks/use-panel-collapsed";
import { useFamilyTreeState } from "@/hooks/use-pedigree";
import { writePanelCollapsed } from "@/lib/panel-collapse";
import { toggleId } from "@/lib/pedigree/collapse";
import { layoutPedigree } from "@/lib/pedigree/layout";
import type { AddRelativeInput, AddRelativeRelation } from "@/lib/pedigree/types";
import { canonicalGender } from "@/server/family/person-fields";

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.2;

type View = { x: number; y: number; zoom: number };

export function FamilyTree({ familyId }: { familyId: string }) {
  const me = useMe();
  const tree = useFamilyTreeState(familyId);
  const [view, setView] = useState<View>({ x: 24, y: 24, zoom: 1 });
  const [modal, setModal] = useState<{
    relation: AddRelativeRelation;
    targetPersonId: string;
    parentRole?: "father" | "mother" | "parent";
    personId?: string;
  } | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionPending, setActionPending] = useState(false);
  const [movePersonId, setMovePersonId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<"remove" | "delete" | null>(null);
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; viewX: number; viewY: number } | null>(null);
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const fittedRoot = useRef<string | null>(null);

  const data = tree.view;
  const homePersonId = me.data?.person.id ?? "";
  const collapse = tree.collapse;

  const layout = useMemo(() => {
    if (!data) return null;
    return layoutPedigree({
      rootPersonId: data.rootPersonId,
      people: data.people.filter((person) => !data.unplacedPersonIds.includes(person.personId) || person.personId === data.rootPersonId),
      links: data.links,
      collapse,
      canEdit: data.canEdit,
      mode: "portrait",
    });
  }, [collapse, data]);

  const people = useMemo(() => new Map(data?.people.map((person) => [person.personId, person]) ?? []), [data]);
  const layoutRef = useRef(layout);

  useEffect(() => {
    layoutRef.current = layout;
  }, [layout]);

  const fit = useCallback(() => {
    const box = viewport.current?.getBoundingClientRect();
    const current = layoutRef.current;
    if (!box || !current) return;
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min((box.width - 32) / current.width, (box.height - 32) / current.height)));
    setView({
      zoom,
      x: (box.width - current.width * zoom) / 2,
      y: (box.height - current.height * zoom) / 2,
    });
  }, []);

  useEffect(() => {
    if (!data) return;
    if (fittedRoot.current === data.rootPersonId) return;
    fittedRoot.current = data.rootPersonId;
    fit();
  }, [data, fit]);

  function zoomAt(nextZoom: number, clientX: number, clientY: number) {
    const box = viewport.current?.getBoundingClientRect();
    if (!box) return;
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom));
    const px = clientX - box.left;
    const py = clientY - box.top;
    setView((current) => ({
      zoom,
      x: px - ((px - current.x) / current.zoom) * zoom,
      y: py - ((py - current.y) / current.zoom) * zoom,
    }));
  }

  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    function onWheel(event: globalThis.WheelEvent) {
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.08 : 0.92;
      zoomAt(view.zoom * factor, event.clientX, event.clientY);
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [layout, view.zoom]);

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    (event.currentTarget as HTMLDivElement).setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 1) {
      drag.current = { x: event.clientX, y: event.clientY, viewX: view.x, viewY: view.y };
    }
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      if (a && b) pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom: view.zoom };
      drag.current = null;
    }
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      if (!a || !b) return;
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      zoomAt(pinch.current.zoom * (distance / pinch.current.distance), (a.x + b.x) / 2, (a.y + b.y) / 2);
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      setView((current) => ({ ...current, x: current.x + (event.clientX - midX) * 0, y: current.y + (event.clientY - midY) * 0 }));
      return;
    }
    if (!drag.current) return;
    setView((current) => ({
      ...current,
      x: drag.current!.viewX + (event.clientX - drag.current!.x),
      y: drag.current!.viewY + (event.clientY - drag.current!.y),
    }));
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) drag.current = null;
  }

  function submitRelative(input: AddRelativeInput) {
    try {
      tree.addRelative(input);
      setAddError(null);
      setModal(null);
    } catch (error) {
      setAddError(error instanceof Error ? error.message : "Could not add that relative");
    }
  }

  if (tree.isLoading) {
    return <p className="p-6 text-sm text-muted-foreground">Loading tree…</p>;
  }
  if (tree.isError || !data || !layout) {
    return <p className="p-6 text-sm text-destructive">Tree could not be loaded.</p>;
  }

  const modalTarget = modal ? people.get(modal.targetPersonId) ?? null : null;
  const saveFailed = Boolean(tree.syncError);
  const saveWarning =
    tree.syncError && tree.syncError !== "Request failed"
      ? tree.syncError
      : "The server could not finish that request";
  const selectedPerson = selectedPersonId ? people.get(selectedPersonId) ?? null : null;
  const movePerson = movePersonId ? people.get(movePersonId) ?? null : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
        <div>
          <h1 className="text-lg font-semibold">Family tree</h1>
          <p className="text-xs text-muted-foreground">Portrait view. Click a person to see their details.</p>
          {saveFailed ? (
            <div
              role="alert"
              className="mt-1 flex max-w-md items-start gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 px-2 py-1.5 text-xs"
            >
              <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <p>This tree change was not saved. {saveWarning}</p>
            </div>
          ) : tree.pendingCount || actionPending ? (
            <p className="text-xs text-muted-foreground">Saving in the background…</p>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label="Zoom out"
            onClick={() => {
              const box = viewport.current?.getBoundingClientRect();
              zoomAt(view.zoom * 0.9, (box?.left ?? 0) + (box?.width ?? 0) / 2, (box?.top ?? 0) + (box?.height ?? 0) / 2);
            }}
          >
            <MinusIcon />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label="Zoom in"
            onClick={() => {
              const box = viewport.current?.getBoundingClientRect();
              zoomAt(view.zoom * 1.1, (box?.left ?? 0) + (box?.width ?? 0) / 2, (box?.top ?? 0) + (box?.height ?? 0) / 2);
            }}
          >
            <PlusIcon />
          </Button>
          <Button type="button" size="icon" variant="outline" aria-label="Fit tree" onClick={fit}>
            <MaximizeIcon />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label="Return to home person"
            onClick={() => tree.setRootPersonId(homePersonId || data.rootPersonId)}
          >
            <HomeIcon />
          </Button>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div
          ref={viewport}
          className="relative min-h-0 flex-1 touch-none overflow-hidden bg-muted/40"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div
            className="absolute origin-top-left"
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`, width: layout.width, height: layout.height }}
          >
            <svg className="absolute inset-0" width={layout.width} height={layout.height} aria-hidden>
              {layout.edges.map((edge) => (
                <polyline
                  key={edge.id}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  className="text-border"
                  points={edge.points.map((point) => `${point.x},${point.y}`).join(" ")}
                />
              ))}
              {layout.childBars.map((bar) => (
                <g key={`bar-${bar.id}`}>
                  {bar.parents.map((parent) => (
                    <line
                      key={`${bar.id}-${parent.personId}`}
                      x1={parent.x}
                      y1={parent.y}
                      x2={parent.x}
                      y2={bar.y}
                      stroke="currentColor"
                      strokeWidth="1.5"
                      className="text-border"
                    />
                  ))}
                  <line x1={bar.x1} y1={bar.y} x2={bar.x2} y2={bar.y} stroke="currentColor" strokeWidth="1.5" className="text-border" />
                </g>
              ))}
            </svg>
            {layout.childBars.flatMap((bar) =>
              bar.dots.map((dot) => {
                const child = people.get(dot.personId);
                const gender = canonicalGender(child?.sex ?? dot.sex);
                const role = gender === "Female" ? "daughter" : gender === "Male" ? "son" : "child";
                return (
                  <button
                    key={`dot-${bar.id}-${dot.personId}`}
                    type="button"
                    aria-label={`${child?.displayName || child?.givenName || "Child"}, ${role}`}
                    className={`absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-background ${
                      gender === "Female" ? "bg-pink-500" : gender === "Male" ? "bg-blue-500" : "bg-muted-foreground"
                    }`}
                    style={{ left: dot.x, top: dot.y }}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => {
                      const userId = me.data?.userId || me.data?.person.id;
                      if (userId) {
                        writePanelCollapsed(userId, "Tree member", false);
                        emitPanelCollapse();
                      }
                      setSelectedPersonId(dot.personId);
                    }}
                  />
                );
              }),
            )}
            {layout.nodes.map((node) => {
              if (node.kind === "add") {
                return (
                  <button
                    key={node.id}
                    type="button"
                    className="absolute rounded-md border border-dashed border-muted-foreground/50 bg-background/80 text-xs text-muted-foreground hover:bg-background"
                    style={{ left: node.x, top: node.y, width: node.width, height: node.height }}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() =>
                      setModal({
                        relation: node.slot ?? "child",
                        targetPersonId: node.targetPersonId ?? data.rootPersonId,
                        parentRole: node.parentRole,
                      })
                    }
                  >
                    {node.label}
                  </button>
                );
              }
              const person = node.personId ? people.get(node.personId) : null;
              if (!person) return null;
              return (
                <div
                  key={node.id}
                  className="absolute"
                  style={{ left: node.x, top: node.y, width: node.width, height: node.height }}
                  onPointerDown={(event) => event.stopPropagation()}
                >
                  <TreePersonCard
                    person={person}
                    selected={person.personId === selectedPersonId}
                    onSelect={() => {
                      const userId = me.data?.userId || me.data?.person.id;
                      if (userId) {
                        writePanelCollapsed(userId, "Tree member", false);
                        emitPanelCollapse();
                      }
                      setSelectedPersonId(person.personId);
                    }}
                  />
                </div>
              );
            })}
            {layout.ancestorToggles.map((toggle) => (
              <button
                key={`anc-${toggle.personId}`}
                type="button"
                aria-label={toggle.collapsed ? "Expand ancestors" : "Collapse ancestors"}
                className="absolute flex size-5 -translate-x-1/2 items-center justify-center rounded-full border bg-background text-[10px]"
                style={{ left: toggle.x, top: toggle.y }}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => tree.setCollapse((current) => ({ ...current, ancestors: toggleId(current.ancestors, toggle.personId) }))}
              >
                {toggle.collapsed ? "+" : "−"}
              </button>
            ))}
            {layout.descendantToggles.map((toggle) => (
              <button
                key={`des-${toggle.coupleId}`}
                type="button"
                aria-label={toggle.collapsed ? "Expand descendants" : "Collapse descendants"}
                className="absolute flex size-5 -translate-x-1/2 items-center justify-center rounded-full border bg-background text-[10px]"
                style={{ left: toggle.x, top: toggle.y }}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => tree.setCollapse((current) => ({ ...current, descendants: toggleId(current.descendants, toggle.coupleId) }))}
              >
                {toggle.collapsed ? "+" : "−"}
              </button>
            ))}
          </div>
        </div>
        {selectedPerson ? (
          <TreeMemberPanel
            familyId={familyId}
            person={selectedPerson}
            canEdit={data.canEdit}
            isRoot={selectedPerson.personId === data.rootPersonId}
            pending={actionPending || Boolean(tree.pendingCount)}
            onViewTree={() => tree.setRootPersonId(selectedPerson.personId)}
            onAddRelative={(relation) => {
              setAddError(null);
              setModal({
                relation,
                targetPersonId: selectedPerson.personId,
                parentRole: relation === "parent" ? "parent" : undefined,
              });
            }}
            onMove={() => {
              setActionError(null);
              setMovePersonId(selectedPerson.personId);
            }}
            onRemove={() => {
              setActionError(null);
              setConfirmAction("remove");
            }}
            onDelete={() => {
              setActionError(null);
              setConfirmAction("delete");
            }}
            onSaved={(person) => tree.patchPerson(person.personId, person)}
            onClose={() => setSelectedPersonId(null)}
          />
        ) : null}
      </div>
      {modal && modalTarget ? (
        <AddRelativeModal
          key={`${modal.targetPersonId}-${modal.relation}-${modal.parentRole ?? ""}-${modal.personId ?? ""}`}
          open
          onOpenChange={(open) => {
            if (!open) {
              setModal(null);
              setAddError(null);
            }
          }}
          target={modalTarget}
          people={data.people}
          initialRelation={modal.relation}
          initialPersonId={modal.personId}
          parentRole={modal.parentRole}
          saving={false}
          error={addError}
          onSubmit={async (input) => {
            submitRelative(input);
          }}
        />
      ) : null}
      {movePerson ? (
        <MoveTreeMemberModal
          open
          onOpenChange={(open) => {
            if (!open) {
              setMovePersonId(null);
              setActionError(null);
            }
          }}
          person={movePerson}
          people={data.people}
          saving={actionPending}
          error={actionError}
          onSubmit={async (input) => {
            setActionPending(true);
            try {
              await tree.moveRelative(input);
              setMovePersonId(null);
              setActionError(null);
            } catch (error) {
              setActionError(error instanceof Error ? error.message : "Could not change that relationship");
            } finally {
              setActionPending(false);
            }
          }}
        />
      ) : null}
      {selectedPerson && confirmAction ? (
        <ConfirmTreeActionModal
          open
          onOpenChange={(open) => {
            if (!open) {
              setConfirmAction(null);
              setActionError(null);
            }
          }}
          title={confirmAction === "delete" ? `Delete ${selectedPerson.displayName}` : `Remove ${selectedPerson.displayName}`}
          description={
            confirmAction === "delete"
              ? `${selectedPerson.displayName} will be deleted from this family tree and directory.`
              : `${selectedPerson.displayName} will leave the tree and stay in Members or Extended Family.`
          }
          confirmLabel={confirmAction === "delete" ? "Delete" : "Remove"}
          destructive={confirmAction === "delete"}
          saving={actionPending}
          error={actionError}
          onConfirm={async () => {
            setActionPending(true);
            try {
              if (confirmAction === "delete") await tree.deleteFromTree(selectedPerson.personId);
              else await tree.removeFromTree(selectedPerson.personId);
              setConfirmAction(null);
              setActionError(null);
              setSelectedPersonId(null);
            } catch (error) {
              setActionError(error instanceof Error ? error.message : "Could not update the tree");
            } finally {
              setActionPending(false);
            }
          }}
        />
      ) : null}
    </div>
  );
}
