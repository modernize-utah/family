"use client";

import { Check, Loader2, Plus, Sparkles, ThumbsDown, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { usePalette, useSavePalette, useSuggestColors } from "@/hooks/use-palette";
import {
  addPaletteColor,
  colorName,
  hasPaletteInput,
  MAX_PALETTE_COLORS,
  MAX_PALETTE_NOTES,
  MAX_PREVIOUS_SUGGESTIONS,
  normalizeHex,
  PALETTE_PRESETS,
  type Palette,
  type PaletteColor,
  type PaletteList,
  type PaletteSuggestions,
} from "@/lib/palette";
import { textColorOn } from "@/lib/person-avatar";
import { cn } from "@/lib/utils";

const LISTS: Record<PaletteList, { title: string; help: string; empty: string; add: string }> = {
  likes: {
    title: "Colors that fit me",
    help: "Pick the colors you feel best in.",
    empty: "No colors picked yet.",
    add: "Add colors that fit me",
  },
  dislikes: {
    title: "Colors I don’t care for",
    help: "Pick the colors you would rather avoid.",
    empty: "Nothing to avoid yet.",
    add: "Add colors I don’t care for",
  },
};

const has = (colors: PaletteColor[], hex: string) => colors.some((color) => color.hex === hex);
const same = (a: Palette, b: Palette) =>
  JSON.stringify({ ...a, notes: a.notes.trim() }) === JSON.stringify({ ...b, notes: b.notes.trim() });

function Swatch({ hex, className }: { hex: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("block shrink-0 rounded-full border border-foreground/15", className)}
      style={{ backgroundColor: hex }}
    />
  );
}

function ColorPicker({
  list,
  palette,
  onToggle,
  onAdd,
  onDone,
}: {
  list: PaletteList;
  palette: Palette;
  onToggle: (color: PaletteColor) => void;
  onAdd: (color: PaletteColor) => void;
  onDone: () => void;
}) {
  const [text, setText] = useState("#3b82f6");
  const custom = normalizeHex(text.trim().startsWith("#") ? text : `#${text.trim()}`);
  const other: PaletteList = list === "likes" ? "dislikes" : "likes";
  const full = palette[list].length >= MAX_PALETTE_COLORS;
  const id = `palette-${list}-hex`;

  function addCustom(event: FormEvent) {
    event.preventDefault();
    if (custom) {
      onAdd({ hex: custom, name: colorName(custom) });
    }
  }

  return (
    <div role="group" aria-label={`Choose ${LISTS[list].title.toLowerCase()}`} className="flex flex-col gap-4 rounded-lg border bg-muted/30 p-3">
      <div className="grid grid-cols-8 gap-2 sm:grid-cols-10">
        {PALETTE_PRESETS.map((color) => {
          const selected = has(palette[list], color.hex);
          const elsewhere = has(palette[other], color.hex);
          const Icon = list === "likes" ? Check : X;
          return (
            <button
              key={color.hex}
              type="button"
              aria-label={color.name}
              aria-pressed={selected}
              title={elsewhere ? `${color.name} (moves from ${LISTS[other].title})` : color.name}
              disabled={full && !selected}
              onClick={() => onToggle(color)}
              className={cn(
                "flex aspect-square w-full items-center justify-center justify-self-center rounded-full border border-foreground/15 sm:max-w-10",
                "outline-offset-4 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-40",
                selected && "ring-2 ring-foreground ring-offset-2 ring-offset-background",
                elsewhere && "opacity-35 hover:opacity-80",
              )}
              style={{ backgroundColor: color.hex, color: textColorOn(color.hex) }}
            >
              {selected ? <Icon className="size-4" aria-hidden /> : null}
            </button>
          );
        })}
      </div>
      {palette[other].some((color) => has(PALETTE_PRESETS, color.hex)) ? (
        <p className="text-xs text-muted-foreground">Faded colors are in “{LISTS[other].title}”. Picking one moves it here.</p>
      ) : null}
      {full ? <p className="text-xs text-muted-foreground">This list is full at {MAX_PALETTE_COLORS} colors.</p> : null}
      <form className="flex flex-wrap items-center gap-2" onSubmit={addCustom}>
        <Label htmlFor={id} className="mr-1">
          Custom color
        </Label>
        <input
          type="color"
          aria-label="Pick a custom color"
          value={custom ?? "#3b82f6"}
          onChange={(event) => setText(event.target.value)}
          className="h-8 w-10 cursor-pointer rounded-md border bg-transparent p-0.5"
        />
        <Input
          id={id}
          value={text}
          maxLength={7}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={!custom}
          onChange={(event) => setText(event.target.value)}
          className="w-24 font-mono"
        />
        <Button type="submit" variant="outline" disabled={!custom || full || has(palette[list], custom)}>
          Add
        </Button>
        <Button type="button" variant="secondary" className="ml-auto" onClick={onDone}>
          Done
        </Button>
      </form>
    </div>
  );
}

function PaletteEditor({ personId, saved }: { personId: string; saved: Palette }) {
  const save = useSavePalette();
  const suggest = useSuggestColors();
  const [draft, setDraft] = useState(saved);
  const [base, setBase] = useState(saved);
  const [result, setResult] = useState<PaletteSuggestions | null>(null);
  const [picking, setPicking] = useState<PaletteList | null>(null);
  const [previous, setPrevious] = useState<string[]>([]);
  // Follow changes saved elsewhere, such as by the assistant, unless this draft has edits.
  if (base !== saved) {
    setBase(saved);
    if (same(draft, base)) {
      setDraft(saved);
    }
  }
  const dirty = !same(draft, saved);

  const add = (list: PaletteList, color: PaletteColor) => setDraft((current) => addPaletteColor(current, list, color));
  const remove = (list: PaletteList, hex: string) =>
    setDraft((current) => ({ ...current, [list]: current[list].filter((color) => color.hex !== hex) }));

  function requestSuggestions() {
    suggest.mutate(
      { personId, palette: draft, previous },
      {
        onSuccess: (next) => {
          setResult(next);
          setPrevious((seen) => [...seen, ...next.suggestions.map((s) => s.hex)].slice(-MAX_PREVIOUS_SUGGESTIONS));
        },
      },
    );
  }

  const canSuggest = hasPaletteInput(draft);

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>My Palette</CardTitle>
          <CardDescription>Keep track of the colors that suit you and the ones you’d skip. Only you can see this.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          {(["likes", "dislikes"] as const).map((list) => {
            const copy = LISTS[list];
            const open = picking === list;
            return (
              <section key={list} aria-labelledby={`palette-${list}`} className="flex flex-col gap-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-col gap-1">
                    <h2 id={`palette-${list}`} className="text-sm font-medium">
                      {copy.title}
                    </h2>
                    <p className="text-sm text-muted-foreground">{copy.help}</p>
                  </div>
                  {open ? null : (
                    <Button type="button" variant="outline" aria-label={copy.add} onClick={() => setPicking(list)}>
                      <Plus aria-hidden />
                      Add colors
                    </Button>
                  )}
                </div>
                {draft[list].length ? (
                  <ul className="flex flex-wrap gap-2">
                    {draft[list].map((color) => (
                      <li key={color.hex} title={color.hex} className="flex items-center gap-2 rounded-full border py-1 pr-1 pl-1.5 text-sm">
                        <Swatch hex={color.hex} className="size-6" />
                        {color.name}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          className="rounded-full"
                          aria-label={`Remove ${color.name}`}
                          onClick={() => remove(list, color.hex)}
                        >
                          <X aria-hidden />
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground italic">{copy.empty}</p>
                )}
                {open ? (
                  <ColorPicker
                    list={list}
                    palette={draft}
                    onAdd={(color) => add(list, color)}
                    onToggle={(color) => (has(draft[list], color.hex) ? remove(list, color.hex) : add(list, color))}
                    onDone={() => setPicking(null)}
                  />
                ) : null}
              </section>
            );
          })}
          <div className="flex flex-col gap-2">
            <Label htmlFor="palette-notes">Describe your color likes and dislikes</Label>
            <Textarea
              id="palette-notes"
              rows={5}
              maxLength={MAX_PALETTE_NOTES}
              className="min-h-28"
              placeholder="For example: I love warm, earthy tones and deep greens. Bright yellow washes me out, and I avoid neon colors."
              value={draft.notes}
              onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))}
            />
          </div>
        </CardContent>
        <CardFooter className="flex-wrap gap-3">
          <Button type="button" disabled={!dirty || save.isPending} onClick={() => save.mutate({ personId, palette: draft })}>
            {save.isPending ? "Saving…" : "Save palette"}
          </Button>
          {save.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {save.error.message}
            </p>
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              {dirty ? "You have unsaved changes." : save.isSuccess ? "Palette saved." : ""}
            </p>
          )}
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Complementary colors</CardTitle>
          <CardDescription>
            Get ideas for colors that go with your palette. When AI is available, your colors and notes are sent to an AI
            provider to make these suggestions.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" disabled={!canSuggest || suggest.isPending} onClick={requestSuggestions}>
              {suggest.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
              {suggest.isPending ? "Finding colors…" : result ? "Suggest more colors" : "Suggest complementary colors"}
            </Button>
            {!canSuggest ? <p className="text-sm text-muted-foreground">Add a color or write a note first.</p> : null}
          </div>
          {suggest.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {suggest.error.message}
            </p>
          ) : null}
          <div aria-live="polite" className="flex flex-col gap-3 empty:hidden">
            {result?.notice ? (
              <p className="rounded-lg border bg-muted/40 p-3 text-sm whitespace-pre-line">{result.notice}</p>
            ) : result && result.suggestions.length === 0 ? (
              <p className="text-sm text-muted-foreground">No new colors fit right now. Try changing your colors or notes.</p>
            ) : result ? (
              <>
                <p className="text-xs text-muted-foreground">
                  {result.source === "ai" ? "Suggested by AI." : "Suggested using color-wheel pairings."}
                </p>
                <ul className="grid gap-3 sm:grid-cols-2">
                  {result.suggestions.map((color) => {
                    const liked = has(draft.likes, color.hex);
                    const disliked = has(draft.dislikes, color.hex);
                    return (
                      <li key={color.hex} className="flex gap-3 rounded-lg border p-3">
                        <Swatch hex={color.hex} className="size-12 rounded-lg" />
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <p className="text-sm font-medium">
                            {color.name} <span className="font-mono text-xs font-normal text-muted-foreground">{color.hex}</span>
                          </p>
                          {color.reason ? <p className="text-sm text-muted-foreground">{color.reason}</p> : null}
                          <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
                            <Button
                              type="button"
                              size="sm"
                              variant={liked ? "secondary" : "outline"}
                              aria-label={`Add ${color.name} to my palette`}
                              disabled={!liked && draft.likes.length >= MAX_PALETTE_COLORS}
                              aria-pressed={liked}
                              onClick={() => (liked ? remove("likes", color.hex) : add("likes", color))}
                            >
                              {liked ? <Check aria-hidden /> : <Plus aria-hidden />}
                              {liked ? "Added" : "Add"}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant={disliked ? "secondary" : "ghost"}
                              aria-label={`Not for me: ${color.name}`}
                              disabled={!disliked && draft.dislikes.length >= MAX_PALETTE_COLORS}
                              aria-pressed={disliked}
                              onClick={() => (disliked ? remove("dislikes", color.hex) : add("dislikes", color))}
                            >
                              <ThumbsDown aria-hidden />
                              Not for me
                            </Button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {dirty ? (
                  <Button
                    type="button"
                    className="self-start"
                    disabled={save.isPending}
                    onClick={() => save.mutate({ personId, palette: draft })}
                  >
                    Save changes
                  </Button>
                ) : null}
              </>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </>
  );
}

export function PalettePanel() {
  const query = usePalette();
  if (query.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading your palette…</p>;
  }
  if (!query.data) {
    return <p className="text-sm text-destructive">Your palette could not be loaded.</p>;
  }
  return <PaletteEditor key={query.data.personId} personId={query.data.personId} saved={query.data.palette} />;
}
