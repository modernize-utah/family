"use client";

import { useState } from "react";
import { FavoriteEditorDialog } from "@/components/favorite-editor-dialog";
import { FavoriteViewDialog, FavoritesGrid } from "@/components/favorites-list";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ModalFooter } from "@/components/ui/modal";
import { useDeleteFavorite, useOwnFavorites, useRetireFavorite } from "@/hooks/use-favorites";

type View = { mode: "closed" } | { mode: "add" } | { mode: "view" | "edit"; id: string };

export function FavoritesPanel() {
  const favorites = useOwnFavorites();
  const retire = useRetireFavorite();
  const remove = useDeleteFavorite();
  const [view, setView] = useState<View>({ mode: "closed" });
  const [confirming, setConfirming] = useState(false);

  if (favorites.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading favorite things…</p>;
  }
  if (favorites.isError || !favorites.data) {
    return <p className="text-sm text-destructive">Favorite things could not be loaded.</p>;
  }

  const selected = "id" in view ? favorites.data.find((favorite) => favorite.id === view.id) : undefined;
  const busy = retire.isPending || remove.isPending;
  const error = retire.error ?? remove.error;

  function go(next: View) {
    retire.reset();
    remove.reset();
    setConfirming(false);
    setView(next);
  }

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      go({ mode: "closed" });
    } catch {
      // The mutation error is shown in the dialog.
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Favorite Things</CardTitle>
        <CardDescription>Share what you love, what you don’t, and what to keep in mind.</CardDescription>
        <CardAction>
          <Button type="button" onClick={() => go({ mode: "add" })}>
            Add
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <FavoritesGrid
          favorites={favorites.data}
          onOpen={(favorite) => go({ mode: "view", id: favorite.id })}
          emptyText={favorites.data.length > 0 ? "No current favorites." : "No favorite things yet."}
        />
      </CardContent>

      {view.mode === "add" ? (
        <FavoriteEditorDialog favorite={null} onDone={() => go({ mode: "closed" })} onCancel={() => go({ mode: "closed" })} />
      ) : null}
      {view.mode === "edit" && selected ? (
        <FavoriteEditorDialog
          favorite={selected}
          onDone={() => go({ mode: "view", id: selected.id })}
          onCancel={() => go({ mode: "view", id: selected.id })}
        />
      ) : null}
      {view.mode === "view" && selected ? (
        <FavoriteViewDialog
          favorite={selected}
          showVisibility
          onClose={() => (!busy ? go({ mode: "closed" }) : undefined)}
          actions={
            <ModalFooter
              message={
                error || confirming ? (
                  <>
                    {error ? (
                      <p role="alert" className="text-destructive">
                        {error.message}
                      </p>
                    ) : null}
                    {confirming ? (
                      <p>Delete “{selected.title}” and all of its items and images? This cannot be undone.</p>
                    ) : null}
                  </>
                ) : null
              }
            >
              {confirming ? (
                <>
                  <Button type="button" variant="secondary" disabled={busy} onClick={() => go({ mode: "view", id: selected.id })}>
                    Cancel
                  </Button>
                  <Button type="button" variant="destructive" disabled={busy} onClick={() => void run(() => remove.mutateAsync(selected.id))}>
                    Delete forever
                  </Button>
                </>
              ) : (
                <>
                  <Button type="button" variant="secondary" disabled={busy} onClick={() => setConfirming(true)}>
                    Delete
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void run(() => retire.mutateAsync({ id: selected.id, retired: !selected.retiredAt }))}
                  >
                    {selected.retiredAt ? "Restore" : "Retire"}
                  </Button>
                  <Button type="button" disabled={busy} onClick={() => go({ mode: "edit", id: selected.id })}>
                    Edit
                  </Button>
                </>
              )}
            </ModalFooter>
          }
        />
      ) : null}
    </Card>
  );
}
