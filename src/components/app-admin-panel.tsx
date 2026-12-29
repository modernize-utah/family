"use client";

import { FormEvent, useState } from "react";
import { AiModelsAdmin } from "@/components/ai-models-admin";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCanvasHosts, useDeleteCanvasHost, useSaveCanvasHost } from "@/hooks/use-canvas";
import { useMe } from "@/hooks/use-me";

export function AppAdminPanel() {
  const me = useMe();
  const hosts = useCanvasHosts(Boolean(me.data?.isAppAdmin));
  const save = useSaveCanvasHost();
  const remove = useDeleteCanvasHost();
  const [canvasUrl, setCanvasUrl] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");

  async function onSave(event: FormEvent) {
    event.preventDefault();
    await save.mutateAsync({ canvasUrl, displayName, clientId, clientSecret, enabled: true });
    setCanvasUrl("");
    setDisplayName("");
    setClientId("");
    setClientSecret("");
  }

  if (me.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }
  if (!me.data?.isAppAdmin) {
    return <p className="text-sm text-destructive">An AppAdmin is required.</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold">App</h2>
        <p className="text-sm text-muted-foreground">Manage Canvas school keys and the AI models available in the app.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Canvas schools</CardTitle>
          <CardDescription>Members can sign in with Canvas OAuth after a school key is saved.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <form className="flex flex-col gap-2" onSubmit={onSave}>
            <Label htmlFor="admin-canvas-url">School Canvas URL</Label>
            <Input id="admin-canvas-url" value={canvasUrl} onChange={(event) => setCanvasUrl(event.target.value)} required />
            <Label htmlFor="admin-canvas-name">Display name</Label>
            <Input id="admin-canvas-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
            <Label htmlFor="admin-canvas-client">Developer key client ID</Label>
            <Input id="admin-canvas-client" value={clientId} onChange={(event) => setClientId(event.target.value)} required />
            <Label htmlFor="admin-canvas-secret">Developer key client secret</Label>
            <Input
              id="admin-canvas-secret"
              type="password"
              value={clientSecret}
              onChange={(event) => setClientSecret(event.target.value)}
              required
            />
            <Button type="submit" disabled={save.isPending}>
              Save school key
            </Button>
          </form>
          {hosts.data?.map((host) => (
            <div key={host.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
              <div>
                <p className="font-medium">{host.displayName || host.host}</p>
                <p className="text-sm text-muted-foreground">
                  {host.host} · {host.enabled ? "Enabled" : "Disabled"} · secret stored
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    save.mutate({
                      id: host.id,
                      canvasUrl: host.host,
                      displayName: host.displayName,
                      clientId: host.clientId,
                      enabled: !host.enabled,
                    })
                  }
                >
                  {host.enabled ? "Disable" : "Enable"}
                </Button>
                <Button type="button" variant="outline" onClick={() => remove.mutate(host.id)}>
                  Delete
                </Button>
              </div>
            </div>
          ))}
          {save.isError ? <p className="text-sm text-destructive">{save.error.message}</p> : null}
          {remove.isError ? <p className="text-sm text-destructive">{remove.error.message}</p> : null}
        </CardContent>
      </Card>
      <AiModelsAdmin />
    </div>
  );
}
