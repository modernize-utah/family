"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { HiOutlineKey } from "react-icons/hi2";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";

type Credential = { id: string; name: string; createdAt: string; prefix?: string };
const KEYS = ["credentials", "keys"];
const CONNECTIONS = ["credentials", "connections"];

function CredentialList({
  title,
  empty,
  items,
  path,
  queryKey,
}: {
  title: string;
  empty: string;
  items: Credential[];
  path: string;
  queryKey: string[];
}) {
  const client = useQueryClient();
  const revoke = useMutation({
    mutationFn: (id: string) => api<void>(path, { method: "DELETE", body: JSON.stringify({ id }) }),
    onSuccess: () => client.invalidateQueries({ queryKey }),
  });
  return (
    <section className="flex flex-col gap-2" aria-label={title}>
      <h3 className="text-sm font-medium">{title}</h3>
      {items.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : null}
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.id} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
            <div className="min-w-0">
              <p className="truncate font-medium">{item.name}</p>
              <p className="text-xs text-muted-foreground">
                {item.prefix ? <code>{item.prefix}… </code> : null}
                Added {new Date(item.createdAt).toLocaleDateString()}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={revoke.isPending}
              aria-label={`Revoke ${item.name}`}
              onClick={() => revoke.mutate(item.id)}
            >
              Revoke
            </Button>
          </li>
        ))}
      </ul>
      {revoke.error ? <p className="text-sm text-destructive">{revoke.error.message}</p> : null}
    </section>
  );
}

export function CredentialsPanel() {
  const [token, setToken] = useState<string | null>(null);
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const client = useQueryClient();
  const keys = useQuery({ queryKey: KEYS, queryFn: () => api<{ keys: Credential[] }>("/api/bff/keys"), retry: false });
  const connections = useQuery({
    queryKey: CONNECTIONS,
    queryFn: () => api<{ mcpUrl: string; connections: Credential[] }>("/api/bff/connections"),
    retry: false,
  });
  const mcpUrl = connections.data?.mcpUrl;

  async function mintJwt() {
    setError(null);
    const response = await fetch("/api/bff/token", { method: "POST" });
    if (!response.ok) {
      setError("Could not issue a JWT.");
      return;
    }
    const body = (await response.json()) as { token: string };
    setToken(body.token);
  }

  async function mintKey() {
    setError(null);
    const response = await fetch("/api/bff/keys", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "workspace" }),
    });
    if (!response.ok) {
      setError("Could not create an API key.");
      return;
    }
    const body = (await response.json()) as { token: string };
    setApiKey(body.token);
    await client.invalidateQueries({ queryKey: KEYS });
  }

  return (
    <Card>
      <CardHeader>
        <HiOutlineKey className="size-6 text-primary" aria-hidden />
        <CardTitle>Machine credentials</CardTitle>
        <CardDescription>
          JWTs and API keys call <code>/api/v1</code> and <code>/mcp</code>.
          Each secret is shown once.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {mcpUrl ? (
          <section className="flex flex-col gap-2" aria-label="MCP server">
            <h3 className="text-sm font-medium">MCP server</h3>
            <p className="text-sm text-muted-foreground">
              Add this address to an AI assistant. It will ask you to sign in and approve access.
            </p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 overflow-x-auto rounded-lg bg-muted px-3 py-1.5 text-xs whitespace-nowrap">
                {mcpUrl}
              </code>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => navigator.clipboard.writeText(mcpUrl).then(() => setCopied(true))}
              >
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </section>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={mintJwt}>
            Issue JWT
          </Button>
          <Button type="button" onClick={mintKey}>
            Create API key
          </Button>
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {token ? (
          <pre className="overflow-x-auto rounded-lg bg-muted p-3 text-xs">{token}</pre>
        ) : null}
        {apiKey ? (
          <pre className="overflow-x-auto rounded-lg bg-muted p-3 text-xs">{apiKey}</pre>
        ) : null}
        {connections.data ? (
          <CredentialList
            title="Connected agents"
            empty="No agents are connected."
            items={connections.data.connections}
            path="/api/bff/connections"
            queryKey={CONNECTIONS}
          />
        ) : null}
        {keys.data ? (
          <CredentialList title="API keys" empty="No active API keys." items={keys.data.keys} path="/api/bff/keys" queryKey={KEYS} />
        ) : null}
      </CardContent>
    </Card>
  );
}
