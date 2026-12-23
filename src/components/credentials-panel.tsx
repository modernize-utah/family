"use client";

import { useState } from "react";
import { HiOutlineKey } from "react-icons/hi2";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function CredentialsPanel() {
  const [token, setToken] = useState<string | null>(null);
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
  }

  return (
    <Card>
      <CardHeader>
        <HiOutlineKey className="size-6 text-primary" aria-hidden />
        <CardTitle>Machine credentials</CardTitle>
        <CardDescription>
          JWTs call <code>/api/v1</code>. API keys call <code>/api/v1</code> and <code>/mcp</code>.
          Each secret is shown once.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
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
      </CardContent>
    </Card>
  );
}
