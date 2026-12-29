"use client";

import { ArrowDownIcon, ArrowUpIcon, PaperclipIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { VisibilitySelect } from "@/components/visibility-select";
import { useSaveFavorite, type FavoriteImageEdit } from "@/hooks/use-favorites";
import { FAVORITE_IMAGE_ACCEPT, shrinkFavoriteImage } from "@/lib/favorite-image";
import {
  FAVORITE_ITEM_MAX,
  FAVORITE_KINDS,
  FAVORITE_KIND_LABELS,
  FAVORITE_MAX_ITEMS,
  FAVORITE_PREFERENCE_MAX,
  FAVORITE_TITLE_MAX,
  normalizeFavorite,
  type Favorite,
  type FavoriteDraft,
  type FavoriteItem,
  type FavoriteKind,
} from "@/lib/favorites";
import type { Visibility } from "@/server/privacy/constants";

type DraftItem = {
  key: string;
  id?: string;
  name: string;
  link: string;
  imageUrl: string | null;
  imageEdit: FavoriteImageEdit;
  preview: string | null;
  open: boolean;
};

type ListKey = "likes" | "dislikes";

type Form = {
  id: string | null;
  title: string;
  kind: FavoriteKind;
  visibility: Visibility;
  preference: string;
  likes: DraftItem[];
  dislikes: DraftItem[];
  pending: Record<ListKey, string>;
};

let nextKey = 0;
const newKey = () => `new-${(nextKey += 1)}`;

function blankItem(name = ""): DraftItem {
  return { key: newKey(), name, link: "", imageUrl: null, imageEdit: null, preview: null, open: false };
}

function savedItem(item: FavoriteItem, previous?: DraftItem, imageEdit: FavoriteImageEdit = null): DraftItem {
  return {
    key: previous?.key ?? item.id,
    id: item.id,
    name: item.name,
    link: item.link ?? "",
    imageUrl: item.imageUrl,
    imageEdit,
    preview: imageEdit ? (previous?.preview ?? null) : null,
    open: previous?.open ?? false,
  };
}

function isBlank(item: DraftItem) {
  return !item.name.trim() && !item.link.trim() && !item.imageEdit && !item.imageUrl;
}

function withSingleSlot(kind: FavoriteKind, likes: DraftItem[]) {
  return kind === "single" && likes.length === 0 ? [blankItem()] : likes;
}

function initialForm(favorite: Favorite | null): Form {
  return {
    id: favorite?.id ?? null,
    title: favorite?.title ?? "",
    kind: favorite?.kind ?? "unranked",
    visibility: favorite?.visibility ?? "immediate",
    preference: favorite?.preference ?? "",
    likes: withSingleSlot(favorite?.kind ?? "unranked", (favorite?.likes ?? []).map((item) => savedItem(item))),
    dislikes: (favorite?.dislikes ?? []).map((item) => savedItem(item)),
    pending: { likes: "", dislikes: "" },
  };
}

/** Folds text still sitting in an "add" box into its list. */
function commitPending(form: Form, list: ListKey): Form {
  const name = form.pending[list].trim();
  if (!name) {
    return form;
  }
  return { ...form, [list]: [...form[list], blankItem(name)], pending: { ...form.pending, [list]: "" } };
}

function ItemImage({ src, className }: { src: string; className: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" className={`shrink-0 rounded-md border object-cover ${className}`} />;
}

function ItemRow({
  item,
  label,
  index,
  count,
  ranked,
  removable,
  onChange,
  onMove,
  onRemove,
  trackPreview,
  onLoading,
}: {
  item: DraftItem;
  label: string;
  index: number;
  count: number;
  ranked: boolean;
  removable: boolean;
  onChange: (patch: Partial<DraftItem>) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  trackPreview: (url: string) => void;
  onLoading: (delta: number) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const shown = item.preview ?? (item.imageEdit === "remove" ? null : item.imageUrl);
  const name = item.name.trim() || label;

  async function onFile(file: File | undefined) {
    if (!file) {
      return;
    }
    setImageError(null);
    setLoading(true);
    onLoading(1);
    try {
      const blob = await shrinkFavoriteImage(file);
      const preview = URL.createObjectURL(blob);
      trackPreview(preview);
      onChange({ imageEdit: blob, preview });
    } catch (error) {
      setImageError(error instanceof Error ? error.message : "That image could not be read");
    } finally {
      setLoading(false);
      onLoading(-1);
      if (fileRef.current) {
        fileRef.current.value = "";
      }
    }
  }

  return (
    <li className="flex flex-col gap-2">
      <div className="flex items-center gap-1">
        {ranked ? <span className="w-6 shrink-0 text-sm text-muted-foreground">{index + 1}.</span> : null}
        {shown && !item.open ? <ItemImage src={shown} className="size-8" /> : null}
        <Input
          value={item.name}
          aria-label={label}
          placeholder={removable ? undefined : "What is your favorite?"}
          maxLength={FAVORITE_ITEM_MAX}
          className="min-w-0 flex-1"
          onChange={(event) => onChange({ name: event.target.value })}
        />
        <Button
          type="button"
          variant={item.open || item.link ? "secondary" : "ghost"}
          size="icon-sm"
          aria-label={`Link and image for ${name}`}
          aria-expanded={item.open}
          title="Link and image"
          onClick={() => onChange({ open: !item.open })}
        >
          <PaperclipIcon aria-hidden />
        </Button>
        {ranked ? (
          <>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${name} up`} disabled={index === 0} onClick={() => onMove(-1)}>
              <ArrowUpIcon aria-hidden />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Move ${name} down`}
              disabled={index === count - 1}
              onClick={() => onMove(1)}
            >
              <ArrowDownIcon aria-hidden />
            </Button>
          </>
        ) : null}
        {removable ? (
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${name}`} onClick={onRemove}>
            <XIcon aria-hidden />
          </Button>
        ) : null}
      </div>
      {item.open ? (
        <div className="flex flex-col gap-2 rounded-md border bg-muted/40 p-2">
          <Input
            value={item.link}
            aria-label={`Link for ${name}`}
            placeholder="Link (optional)"
            inputMode="url"
            onChange={(event) => onChange({ link: event.target.value })}
          />
          <div className="flex flex-wrap items-center gap-2">
            {shown ? <ItemImage src={shown} className="size-14" /> : null}
            <input
              ref={fileRef}
              type="file"
              accept={FAVORITE_IMAGE_ACCEPT}
              aria-label={`Image for ${name}`}
              className="sr-only"
              tabIndex={-1}
              onChange={(event) => void onFile(event.target.files?.[0])}
            />
            <Button type="button" variant="outline" size="sm" disabled={loading} onClick={() => fileRef.current?.click()}>
              {loading ? "Loading…" : shown ? "Change image" : "Add image"}
            </Button>
            {shown ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onChange({ imageEdit: item.imageUrl ? "remove" : null, preview: null })}
              >
                Remove image
              </Button>
            ) : null}
          </div>
          {imageError ? <p className="text-sm text-destructive">{imageError}</p> : null}
        </div>
      ) : null}
    </li>
  );
}

function FavoriteForm({
  favorite,
  onDone,
  onCancel,
  onBusy,
}: {
  favorite: Favorite | null;
  onDone: (favorite: Favorite) => void;
  onCancel: () => void;
  onBusy: (busy: boolean) => void;
}) {
  const save = useSaveFavorite();
  const [form, setForm] = useState<Form>(() => initialForm(favorite));
  const [error, setError] = useState<string | null>(null);
  const [loadingImages, setLoadingImages] = useState(0);
  const previews = useRef<string[]>([]);

  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  function updateList(list: ListKey, change: (items: DraftItem[]) => DraftItem[]) {
    setForm((current) => ({ ...current, [list]: change(current[list]) }));
  }

  function changeKind(kind: FavoriteKind) {
    setForm((current) => {
      const next = commitPending(current, "likes");
      const filled = next.likes.filter((item) => !isBlank(item));
      return { ...next, kind, likes: withSingleSlot(kind, filled) };
    });
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const next = commitPending(commitPending(form, "likes"), "dislikes");
    const likes = next.likes.filter((item) => !isBlank(item));
    const dislikes = next.dislikes.filter((item) => !isBlank(item));
    setForm(next);

    let draft: FavoriteDraft;
    try {
      draft = normalizeFavorite({ ...next, likes, dislikes });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Check this favorite and try again");
      return;
    }

    onBusy(true);
    try {
      const result = await save.mutateAsync({
        id: next.id,
        draft,
        likeImages: likes.map((item) => item.imageEdit),
        dislikeImages: dislikes.map((item) => item.imageEdit),
      });
      onBusy(false);
      if (!result.imageError) {
        onDone(result.favorite);
        return;
      }
      // Keep the saved IDs so a retry updates this favorite and resends only failed images.
      setForm({
        ...initialForm(result.favorite),
        likes: withSingleSlot(
          result.favorite.kind,
          result.favorite.likes.map((item, index) => savedItem(item, likes[index], result.failedLikes[index])),
        ),
        dislikes: result.favorite.dislikes.map((item, index) =>
          savedItem(item, dislikes[index], result.failedDislikes[index]),
        ),
      });
      setError(`Your favorite was saved, but an image was not. ${result.imageError}. Save again to retry.`);
    } catch (caught) {
      onBusy(false);
      setError(caught instanceof Error ? caught.message : "This favorite could not be saved");
    }
  }

  function renderList(list: ListKey) {
    const items = form[list];
    const single = list === "likes" && form.kind === "single";
    const ranked = list === "likes" && form.kind === "ranked";
    const noun = list === "likes" ? "item" : "dislike";
    const Noun = list === "likes" ? "Item" : "Dislike";
    return (
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">
          {list === "dislikes" ? "Dislikes (optional)" : single ? "Favorite" : "Likes"}
        </legend>
        {items.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {items.map((item, index) => (
              <ItemRow
                key={item.key}
                item={item}
                label={single ? "Favorite item" : `${Noun} ${index + 1}`}
                index={index}
                count={items.length}
                ranked={ranked}
                removable={!single || items.length > 1}
                trackPreview={(url) => previews.current.push(url)}
                onLoading={(delta) => setLoadingImages((count) => count + delta)}
                onChange={(patch) =>
                  updateList(list, (all) => all.map((entry) => (entry.key === item.key ? { ...entry, ...patch } : entry)))
                }
                onRemove={() => updateList(list, (all) => all.filter((entry) => entry.key !== item.key))}
                onMove={(direction) =>
                  updateList(list, (all) => {
                    const moved = [...all];
                    const from = moved.findIndex((entry) => entry.key === item.key);
                    const [entry] = moved.splice(from, 1);
                    moved.splice(from + direction, 0, entry);
                    return moved;
                  })
                }
              />
            ))}
          </ul>
        ) : null}
        {single && items.length > 1 ? (
          <p className="text-sm text-destructive">Remove items until one is left, or choose a list format.</p>
        ) : null}
        {!single && items.length < FAVORITE_MAX_ITEMS ? (
          <div className="flex items-center gap-2">
            <Input
              value={form.pending[list]}
              aria-label={`New ${noun}`}
              placeholder={`Add ${list === "likes" ? "an item" : "a dislike"}`}
              maxLength={FAVORITE_ITEM_MAX}
              className="min-w-0 flex-1"
              onChange={(event) => {
                const value = event.target.value;
                setForm((current) => ({ ...current, pending: { ...current.pending, [list]: value } }));
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  setForm((current) => commitPending(current, list));
                }
              }}
            />
            <Button type="button" variant="outline" onClick={() => setForm((current) => commitPending(current, list))}>
              Add {noun}
            </Button>
          </div>
        ) : null}
      </fieldset>
    );
  }

  return (
    <form
      className="flex min-h-0 flex-1 flex-col gap-3"
      onSubmit={onSubmit}
      onKeyDown={(event) => {
        if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
          event.preventDefault();
        }
      }}
    >
      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 py-1">
        <fieldset disabled={save.isPending} className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="favoriteTitle">Title</Label>
            <Input
              id="favoriteTitle"
              value={form.title}
              placeholder="Lego Sets, Ice Cream, Candy…"
              maxLength={FAVORITE_TITLE_MAX}
              required
              onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="favoriteKind">Format</Label>
              <select
                id="favoriteKind"
                className="h-9 rounded-md border bg-background px-2 text-sm"
                value={form.kind}
                onChange={(event) => changeKind(event.target.value as FavoriteKind)}
              >
                {FAVORITE_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {FAVORITE_KIND_LABELS[kind]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="favoriteVisibility">Visibility</Label>
              <VisibilitySelect
                id="favoriteVisibility"
                value={form.visibility}
                onChange={(visibility) => setForm((current) => ({ ...current, visibility }))}
              />
            </div>
          </div>
          {renderList("likes")}
          {renderList("dislikes")}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="favoritePreference">Preference (optional)</Label>
            <Textarea
              id="favoritePreference"
              value={form.preference}
              placeholder="General guidance, like “I prefer fruity and sour more than chocolate”"
              maxLength={FAVORITE_PREFERENCE_MAX}
              onChange={(event) => setForm((current) => ({ ...current, preference: event.target.value }))}
            />
          </div>
        </fieldset>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={save.isPending} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending || loadingImages > 0 || !form.title.trim()}>
          {save.isPending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function FavoriteEditorDialog({
  favorite,
  onDone,
  onCancel,
}: {
  favorite: Favorite | null;
  onDone: (favorite: Favorite) => void;
  onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(open) => (!open && !busy ? onCancel() : undefined)}>
      <DialogContent
        className="flex max-h-[90dvh] max-w-xl flex-col"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{favorite ? "Edit favorite" : "Add favorite"}</DialogTitle>
          <DialogDescription>Use the paperclip on any item to add a link or image.</DialogDescription>
        </DialogHeader>
        <FavoriteForm favorite={favorite} onDone={onDone} onCancel={onCancel} onBusy={setBusy} />
      </DialogContent>
    </Dialog>
  );
}
