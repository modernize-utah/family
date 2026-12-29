"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { AiChildControl } from "@/lib/ai";
import { api } from "@/lib/api";

const KEY = ["agent", "children"];

export function AiChildControls() {
  const client = useQueryClient();
  const controls = useQuery({
    queryKey: KEY,
    queryFn: async () => (await api<{ children: AiChildControl[] }>("/api/agent/children")).children,
    retry: false,
  });
  const update = useMutation({
    mutationFn: (input: { personId: string; chatEnabled: boolean }) =>
      api("/api/agent/children", { method: "PUT", body: JSON.stringify(input) }),
    onSuccess: () => client.invalidateQueries({ queryKey: KEY }),
  });
  if (!controls.data?.length) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>AI assistant for children</CardTitle>
        <CardDescription>
          Children get a limited assistant with safety checks. Turning it off also blocks outside AI agents they connected.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {controls.data.map((child) => (
          <div key={child.personId} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
            <div>
              <p className="font-medium">{child.name}</p>
              <p className="text-xs text-muted-foreground">
                {child.chatEnabled ? "On" : "Off"}
                {child.blockedToday ? ` · ${child.blockedToday} stopped by safety checks today` : ""}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={update.isPending}
              aria-label={`Turn ${child.chatEnabled ? "off" : "on"} AI assistant for ${child.name}`}
              onClick={() => update.mutate({ personId: child.personId, chatEnabled: !child.chatEnabled })}
            >
              Turn {child.chatEnabled ? "off" : "on"}
            </Button>
          </div>
        ))}
        {update.error ? <p className="text-sm text-destructive">{update.error.message}</p> : null}
      </CardContent>
    </Card>
  );
}
