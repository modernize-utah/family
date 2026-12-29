"use client";

import { ChevronRightIcon, ExternalLinkIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FAVORITE_KIND_LABELS, favoriteLinkHost, favoriteSummary, type Favorite, type FavoriteItem } from "@/lib/favorites";
import { cn } from "@/lib/utils";

export function retiredLabel(retiredAt: string) {
  return `Retired ${new Date(retiredAt).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}`;
}

function FavoriteGrid({ favorites, onOpen }: { favorites: Favorite[]; onOpen: (favorite: Favorite) => void }) {
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {favorites.map((favorite) => (
        <li key={favorite.id} className="min-w-0">
          <button
            type="button"
            onClick={() => onOpen(favorite)}
            className={cn(
              "flex h-full w-full flex-col gap-0.5 rounded-lg border bg-card p-3 text-left transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
              favorite.retiredAt && "opacity-70",
            )}
          >
            <span className="w-full truncate text-sm font-medium">{favorite.title}</span>
            <span className="text-xs text-muted-foreground">{favoriteSummary(favorite)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function FavoritesGrid({
  favorites,
  onOpen,
  emptyText,
}: {
  favorites: Favorite[];
  onOpen: (favorite: Favorite) => void;
  emptyText: string;
}) {
  const active = favorites.filter((favorite) => !favorite.retiredAt);
  const retired = favorites
    .filter((favorite) => favorite.retiredAt)
    .sort((a, b) => (b.retiredAt ?? "").localeCompare(a.retiredAt ?? ""));
  return (
    <div className="flex flex-col gap-4">
      {active.length > 0 ? (
        <FavoriteGrid favorites={active} onOpen={onOpen} />
      ) : (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      )}
      {retired.length > 0 ? (
        <details className="group">
          <summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-sm text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
            <ChevronRightIcon aria-hidden className="size-4 transition-transform group-open:rotate-90" />
            Retired ({retired.length})
          </summary>
          <div className="mt-3">
            <FavoriteGrid favorites={retired} onOpen={onOpen} />
          </div>
        </details>
      ) : null}
    </div>
  );
}

function ItemList({ items, ranked }: { items: FavoriteItem[]; ranked: boolean }) {
  const [zoomed, setZoomed] = useState<string | null>(null);
  const List = ranked ? "ol" : "ul";
  return (
    <List className="flex flex-col gap-2">
      {items.map((item, index) => (
        <li key={item.id} className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            {ranked ? <span className="w-5 shrink-0 text-sm font-medium text-muted-foreground">{index + 1}</span> : null}
            {item.imageUrl ? (
              <button
                type="button"
                className="shrink-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={`${zoomed === item.id ? "Shrink" : "Enlarge"} image of ${item.name}`}
                aria-expanded={zoomed === item.id}
                onClick={() => setZoomed(zoomed === item.id ? null : item.id)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.imageUrl} alt={item.name} loading="lazy" className="size-14 rounded-md border bg-muted object-cover" />
              </button>
            ) : null}
            <div className="flex min-w-0 flex-col">
              <span className="text-sm break-words">{item.name}</span>
              {item.link ? (
                <a
                  href={item.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-fit max-w-full items-center gap-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                >
                  <span className="truncate">{favoriteLinkHost(item.link)}</span>
                  <ExternalLinkIcon aria-hidden className="size-3 shrink-0" />
                </a>
              ) : null}
            </div>
          </div>
          {item.imageUrl && zoomed === item.id ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.imageUrl} alt="" className="max-h-80 w-full rounded-md border object-contain" />
          ) : null}
        </li>
      ))}
    </List>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  );
}

export function FavoriteViewDialog({
  favorite,
  onClose,
  showVisibility = false,
  children,
}: {
  favorite: Favorite;
  onClose: () => void;
  showVisibility?: boolean;
  children?: ReactNode;
}) {
  const details = [
    FAVORITE_KIND_LABELS[favorite.kind],
    showVisibility ? favorite.visibility : null,
    favorite.retiredAt ? retiredLabel(favorite.retiredAt) : null,
  ].filter(Boolean);
  return (
    <Dialog open onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="flex max-h-[90dvh] max-w-lg flex-col">
        <DialogHeader>
          <DialogTitle className="break-words">{favorite.title}</DialogTitle>
          <DialogDescription>{details.join(" · ")}</DialogDescription>
        </DialogHeader>
        <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-1 py-1">
          {favorite.preference ? (
            <Section title="Preference">
              <p className="text-sm break-words whitespace-pre-wrap">{favorite.preference}</p>
            </Section>
          ) : null}
          {favorite.likes.length > 0 ? (
            <Section title={favorite.kind === "single" ? "Favorite" : "Likes"}>
              <ItemList items={favorite.likes} ranked={favorite.kind === "ranked"} />
            </Section>
          ) : null}
          {favorite.dislikes.length > 0 ? (
            <Section title="Dislikes">
              <ItemList items={favorite.dislikes} ranked={false} />
            </Section>
          ) : null}
        </div>
        {children ? <div className="mt-4">{children}</div> : null}
      </DialogContent>
    </Dialog>
  );
}

/** Read-only favorites for another person's profile or a public profile. */
export function FavoritesList({ favorites }: { favorites: Favorite[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = favorites.find((favorite) => favorite.id === openId);
  return (
    <>
      <FavoritesGrid favorites={favorites} onOpen={(favorite) => setOpenId(favorite.id)} emptyText="No current favorites." />
      {open ? <FavoriteViewDialog favorite={open} onClose={() => setOpenId(null)} /> : null}
    </>
  );
}
