"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, GripVertical, Info, X } from "lucide-react";
import {
  YAHTZEE_CATEGORY_HELP,
  YAHTZEE_CATEGORY_LABELS,
  YAHTZEE_LOWER_CATEGORIES,
  YAHTZEE_NAME_MAX,
  YAHTZEE_UPPER_CATEGORIES,
  allowedYahtzeeScores,
  type YahtzeeScoreCategory,
} from "@/lib/yahtzee";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { YahtzeePlayerView } from "@/server/games/yahtzee-types";

type Editing = { playerId: string; category: YahtzeeScoreCategory } | null;

function cellValue(player: YahtzeePlayerView, category: YahtzeeScoreCategory): string {
  const value = player.scores[category];
  return value === undefined ? "–" : String(value);
}

function CategoryLabel({ category }: { category: YahtzeeScoreCategory | "upperBonus" }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] text-slate-300">
      {YAHTZEE_CATEGORY_LABELS[category]}
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" className="text-slate-500 hover:text-slate-300" aria-label={`${YAHTZEE_CATEGORY_LABELS[category]} scoring`}>
            <Info className="size-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent>{YAHTZEE_CATEGORY_HELP[category]}</TooltipContent>
      </Tooltip>
    </span>
  );
}

function movePlayer(players: YahtzeePlayerView[], playerId: string, direction: -1 | 1): string[] | null {
  const index = players.findIndex((player) => player.id === playerId);
  const nextIndex = index + direction;
  if (index < 0 || nextIndex < 0 || nextIndex >= players.length) {
    return null;
  }
  const next = players.map((player) => player.id);
  const [moved] = next.splice(index, 1);
  next.splice(nextIndex, 0, moved!);
  return next;
}

export function YahtzeeScorecard({
  players,
  canReorder = false,
  onScore,
  onRemove,
  onReorder,
  onRename,
}: {
  players: YahtzeePlayerView[];
  canReorder?: boolean;
  onScore: (playerId: string, category: YahtzeeScoreCategory, value: number | null) => void;
  onRemove?: (playerId: string) => void;
  onReorder?: (playerIds: string[]) => void;
  onRename?: (playerId: string, displayName: string) => void;
}) {
  const [editing, setEditing] = useState<Editing>(null);
  const [draft, setDraft] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const renameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  useEffect(() => {
    renameRef.current?.focus();
    renameRef.current?.select();
  }, [renamingId]);

  function startRename(player: YahtzeePlayerView) {
    if (!player.canRename || !onRename) {
      return;
    }
    setRenamingId(player.id);
    setRenameDraft(player.displayName);
  }

  function commitRename(player: YahtzeePlayerView) {
    const next = renameDraft.trim();
    setRenamingId(null);
    if (next && next !== player.displayName) {
      onRename?.(player.id, next);
    }
  }

  function startEdit(player: YahtzeePlayerView, category: YahtzeeScoreCategory) {
    if (!player.canEdit) {
      return;
    }
    setEditing({ playerId: player.id, category });
    setDraft(player.scores[category] === undefined ? "" : String(player.scores[category]));
  }

  function commit(playerId: string, category: YahtzeeScoreCategory) {
    const trimmed = draft.trim();
    if (trimmed === "") {
      onScore(playerId, category, null);
    } else {
      const value = Number(trimmed);
      if (Number.isInteger(value) && allowedYahtzeeScores(category).includes(value)) {
        onScore(playerId, category, value);
      }
    }
    setEditing(null);
  }

  function renderScoreCell(player: YahtzeePlayerView, category: YahtzeeScoreCategory) {
    const active = editing?.playerId === player.id && editing.category === category;
    if (active) {
      return (
        <td key={player.id} className="px-2 py-1.5">
          <div className="mx-auto flex h-9 w-[4.75rem] items-center overflow-hidden rounded-md bg-[#2a2458] ring-1 ring-violet-400/40">
            <span className="flex h-full w-7 items-center justify-center text-sm text-violet-200">±</span>
            <input
              ref={inputRef}
              value={draft}
              inputMode="numeric"
              aria-label={`${player.displayName} ${YAHTZEE_CATEGORY_LABELS[category]}`}
              className="h-full w-full bg-transparent pr-2 text-center text-sm font-semibold text-white outline-none"
              onChange={(event) => setDraft(event.target.value.replace(/[^\d]/g, "").slice(0, 4))}
              onBlur={() => commit(player.id, category)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.currentTarget.blur();
                }
                if (event.key === "Escape") {
                  setEditing(null);
                }
              }}
            />
          </div>
        </td>
      );
    }
    return (
      <td key={player.id} className="px-2 py-2 text-center">
        <button
          type="button"
          disabled={!player.canEdit}
          onClick={() => startEdit(player, category)}
          className={`min-w-10 text-sm font-semibold ${
            player.scores[category] === undefined ? "text-slate-500" : "text-white"
          } ${player.canEdit ? "hover:text-violet-200" : "cursor-default"}`}
        >
          {cellValue(player, category)}
        </button>
      </td>
    );
  }

  return (
    <TooltipProvider>
      <div className="overflow-x-auto rounded-xl bg-[#0b1020] text-slate-100 shadow-lg ring-1 ring-white/5">
        <table className="min-w-full border-collapse">
          <thead>
            <tr className="border-b border-white/5">
              <th className="sticky left-0 z-10 bg-[#0b1020] px-4 py-3 text-left text-[11px] font-semibold tracking-[0.18em] text-slate-400">
                CATEGORY
              </th>
              {players.map((player, index) => (
                <th
                  key={player.id}
                  className={`${canReorder ? "min-w-[9.5rem]" : "min-w-[5.5rem]"} px-2 py-3 text-center ${draggingId === player.id ? "opacity-60" : ""}`}
                  draggable={canReorder && renamingId !== player.id}
                  onDragStart={(event) => {
                    if (!canReorder || renamingId === player.id) {
                      return;
                    }
                    setDraggingId(player.id);
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", player.id);
                  }}
                  onDragOver={(event) => {
                    if (canReorder) {
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                    }
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const fromId = event.dataTransfer.getData("text/plain") || draggingId;
                    setDraggingId(null);
                    if (!canReorder || !fromId || fromId === player.id || !onReorder) {
                      return;
                    }
                    const next = players.map((row) => row.id);
                    const fromIndex = next.indexOf(fromId);
                    const toIndex = next.indexOf(player.id);
                    if (fromIndex < 0 || toIndex < 0) {
                      return;
                    }
                    next.splice(fromIndex, 1);
                    next.splice(toIndex, 0, fromId);
                    onReorder(next);
                  }}
                  onDragEnd={() => setDraggingId(null)}
                >
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#1a2140] px-2 py-1 text-sm font-semibold text-violet-300">
                    {canReorder ? (
                      <button
                        type="button"
                        className="text-slate-500 hover:text-white disabled:opacity-30"
                        aria-label={`Move ${player.displayName} left`}
                        disabled={index === 0}
                        onMouseDown={(event) => event.stopPropagation()}
                        onClick={() => {
                          const next = movePlayer(players, player.id, -1);
                          if (next) {
                            onReorder?.(next);
                          }
                        }}
                      >
                        <ChevronLeft className="size-3.5" />
                      </button>
                    ) : null}
                    {canReorder ? <GripVertical className="size-3.5 cursor-grab text-slate-500" aria-hidden /> : null}
                    {renamingId === player.id ? (
                      <input
                        ref={renameRef}
                        value={renameDraft}
                        maxLength={YAHTZEE_NAME_MAX}
                        aria-label={`Rename ${player.displayName}`}
                        className="w-20 bg-transparent text-center text-sm font-semibold text-violet-200 outline-none"
                        onMouseDown={(event) => event.stopPropagation()}
                        onChange={(event) => setRenameDraft(event.target.value)}
                        onBlur={() => commitRename(player)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.currentTarget.blur();
                          }
                          if (event.key === "Escape") {
                            setRenamingId(null);
                          }
                        }}
                      />
                    ) : player.canRename ? (
                      <button
                        type="button"
                        className="hover:text-white"
                        aria-label={`Rename ${player.displayName}`}
                        onMouseDown={(event) => event.stopPropagation()}
                        onClick={() => startRename(player)}
                      >
                        {player.displayName}
                      </button>
                    ) : (
                      player.displayName
                    )}
                    {canReorder ? (
                      <button
                        type="button"
                        className="text-slate-500 hover:text-white disabled:opacity-30"
                        aria-label={`Move ${player.displayName} right`}
                        disabled={index === players.length - 1}
                        onMouseDown={(event) => event.stopPropagation()}
                        onClick={() => {
                          const next = movePlayer(players, player.id, 1);
                          if (next) {
                            onReorder?.(next);
                          }
                        }}
                      >
                        <ChevronRight className="size-3.5" />
                      </button>
                    ) : null}
                    {player.canRemove && onRemove ? (
                      <button
                        type="button"
                        className="text-slate-500 hover:text-white"
                        aria-label={`Remove ${player.displayName}`}
                        onMouseDown={(event) => event.stopPropagation()}
                        onClick={() => onRemove(player.id)}
                      >
                        <X className="size-3.5" />
                      </button>
                    ) : null}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={players.length + 1} className="bg-[#12182b] px-4 py-2 text-[11px] font-semibold tracking-[0.16em] text-violet-300">
                UPPER SECTION
              </td>
            </tr>
            {YAHTZEE_UPPER_CATEGORIES.map((category) => (
              <tr key={category} className="border-b border-white/5">
                <td className="sticky left-0 bg-[#0b1020] px-4 py-2">
                  <CategoryLabel category={category} />
                </td>
                {players.map((player) => renderScoreCell(player, category))}
              </tr>
            ))}
            <tr className="border-b border-white/5">
              <td className="sticky left-0 bg-[#0b1020] px-4 py-2">
                <CategoryLabel category="upperBonus" />
              </td>
              {players.map((player) => (
                <td key={player.id} className="px-2 py-2 text-center text-sm text-slate-400">
                  {player.upperBonus}
                </td>
              ))}
            </tr>
            <tr>
              <td colSpan={players.length + 1} className="bg-[#12182b] px-4 py-2 text-[11px] font-semibold tracking-[0.16em] text-violet-300">
                LOWER SECTION
              </td>
            </tr>
            {YAHTZEE_LOWER_CATEGORIES.map((category) => (
              <tr key={category} className="border-b border-white/5">
                <td className="sticky left-0 bg-[#0b1020] px-4 py-2">
                  <CategoryLabel category={category} />
                </td>
                {players.map((player) => renderScoreCell(player, category))}
              </tr>
            ))}
            <tr className="bg-[#12182b]">
              <td className="sticky left-0 bg-[#12182b] px-4 py-3 text-sm font-semibold tracking-[0.14em] text-white">TOTAL</td>
              {players.map((player) => (
                <td key={player.id} className="px-2 py-3 text-center text-sm font-semibold text-white">
                  {player.total}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </TooltipProvider>
  );
}
