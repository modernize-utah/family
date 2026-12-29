"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { modelInputs } from "@/lib/agent-attachments";
import {
  AI_PROVIDERS,
  AI_PROVIDER_LABELS,
  type AiModel,
  type AiModelSyncResult,
  type AiProvider,
  type AiProviderModel,
} from "@/lib/ai";
import { api } from "@/lib/api";

type Catalog = {
  models: AiModel[];
  providers: AiProvider[];
  limits: { childMaxInputRate: number; childMaxOutputRate: number; dailyBudgetUsd: number; childDailyBudgetUsd: number };
};

const KEY = ["ai-admin-models"];
const BASE = "/api/agent/admin";

const NUMBER_FIELDS = [
  ["inputRate", "Input $/M"],
  ["outputRate", "Output $/M"],
  ["cacheReadRate", "Cache read $/M"],
  ["cacheWriteRate", "Cache write $/M"],
  ["contextWindow", "Context tokens"],
  ["maxOutputTokens", "Max output tokens"],
  ["sortOrder", "Sort order"],
] as const;

const FLAGS = [
  ["enabled", "Enabled"],
  ["isDefault", "Provider default"],
  ["childAllowed", "Allowed for children"],
] as const;

type Draft = Pick<AiModel, "provider" | "modelId" | "displayName" | "description" | (typeof FLAGS)[number][0]> &
  Record<(typeof NUMBER_FIELDS)[number][0], string>;

function toDraft(model?: AiModel | AiProviderModel): Draft {
  const current = model && "id" in model ? model : undefined;
  const text = (value: number | null | undefined, fallback = "") => (value == null ? fallback : String(value));
  return {
    provider: model?.provider ?? "openai",
    modelId: model?.modelId ?? "",
    displayName: model?.displayName ?? "",
    description: model?.description ?? "",
    enabled: current?.enabled ?? true,
    isDefault: current?.isDefault ?? false,
    childAllowed: current?.childAllowed ?? false,
    inputRate: text(model?.inputRate),
    outputRate: text(model?.outputRate),
    cacheReadRate: text(model?.cacheReadRate),
    cacheWriteRate: text(model?.cacheWriteRate),
    contextWindow: text(model?.contextWindow, "0"),
    maxOutputTokens: text(model?.maxOutputTokens, "0"),
    sortOrder: text(current?.sortOrder, "100"),
  };
}

function fromDraft(draft: Draft) {
  const optional = (value: string) => (value.trim() === "" ? null : Number(value));
  return {
    ...draft,
    inputRate: Number(draft.inputRate),
    outputRate: Number(draft.outputRate),
    cacheReadRate: optional(draft.cacheReadRate),
    cacheWriteRate: optional(draft.cacheWriteRate),
    contextWindow: Number(draft.contextWindow),
    maxOutputTokens: Number(draft.maxOutputTokens),
    sortOrder: Number(draft.sortOrder),
  };
}

function readsLabel(model: AiModel) {
  const { readsImages, readsDocuments } = modelInputs(model.provider, model.modelId, model.inputModalities ?? []);
  if (readsImages && readsDocuments) return " · Reads images and documents";
  return readsImages ? " · Reads images" : readsDocuments ? " · Reads documents" : "";
}

export function AiModelsAdmin() {
  const client = useQueryClient();
  const catalog = useQuery({ queryKey: KEY, queryFn: () => api<Catalog>(`${BASE}/models`) });
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(toDraft());
  const discovered = useQuery({
    queryKey: [...KEY, "discovered"],
    queryFn: () => api<{ models: AiProviderModel[] }>(`${BASE}/discovered`),
    enabled: editing === "new",
  });
  const invalidate = () =>
    Promise.all([client.invalidateQueries({ queryKey: KEY }), client.invalidateQueries({ queryKey: ["agent"] })]);

  const save = useMutation({
    mutationFn: ({ id, body }: { id: string | null; body: object }) =>
      api(id ? `${BASE}/models/${id}` : `${BASE}/models`, { method: id ? "PATCH" : "POST", body: JSON.stringify(body) }),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`${BASE}/models/${id}`, { method: "DELETE" }),
    onSuccess: invalidate,
  });
  const refresh = useMutation({
    mutationFn: () => api<AiModelSyncResult>(`${BASE}/refresh`, { method: "POST" }),
    onSuccess: invalidate,
  });

  function open(model?: AiModel) {
    save.reset();
    setDraft(toDraft(model));
    setEditing(model?.id ?? "new");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate({ id: editing === "new" ? null : editing, body: fromDraft(draft) }, { onSuccess: () => setEditing(null) });
  }

  const set = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  const limits = catalog.data?.limits;
  const error = save.error ?? remove.error ?? refresh.error ?? catalog.error ?? discovered.error;
  const added = new Set(catalog.data?.models.filter((model) => model.provider === draft.provider).map((model) => model.modelId));
  const choices = (discovered.data?.models ?? []).filter(
    (model) => model.provider === draft.provider && !added.has(model.modelId),
  );
  const found = Object.values(refresh.data?.discovered ?? {}).reduce((sum, count) => sum + count, 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>AI models</CardTitle>
        <CardDescription>
          Rates are US dollars per million tokens. Provider models and rates refresh daily.
          {limits
            ? ` Children can use allowed models up to $${limits.childMaxInputRate} input and $${limits.childMaxOutputRate} output.`
            : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {catalog.data ? (
          <p className="text-sm text-muted-foreground">
            {AI_PROVIDERS.map(
              (provider) =>
                `${AI_PROVIDER_LABELS[provider]}: ${catalog.data.providers.includes(provider) ? "key set" : "no key"}`,
            ).join(" · ")}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => open()}>
            Add model
          </Button>
          <Button type="button" variant="outline" disabled={refresh.isPending} onClick={() => refresh.mutate()}>
            {refresh.isPending ? "Refreshing…" : "Refresh models and rates"}
          </Button>
        </div>
        {refresh.data ? (
          <p className="text-sm text-muted-foreground" role="status">
            {found} provider models found. {refresh.data.updated.length} updated, {refresh.data.unchanged.length} unchanged
            {refresh.data.skipped.map((skip) => `; kept ${skip.model} (${skip.reason})`).join("")}
            {refresh.data.failed.map((failure) => `; ${failure.source} failed (${failure.reason})`).join("")}.
          </p>
        ) : null}
        {error ? <p className="text-sm text-destructive">{error.message}</p> : null}
        {editing ? (
          <form className="grid gap-3 rounded-md border p-3 sm:grid-cols-2" onSubmit={submit}>
            <div className="flex flex-col gap-1">
              <Label htmlFor="ai-provider">Provider</Label>
              <select
                id="ai-provider"
                className="h-9 rounded-md border bg-background px-2 text-sm"
                value={draft.provider}
                disabled={editing !== "new"}
                onChange={(event) => set({ provider: event.target.value as AiProvider })}
              >
                {AI_PROVIDERS.map((provider) => (
                  <option key={provider} value={provider}>
                    {AI_PROVIDER_LABELS[provider]}
                  </option>
                ))}
              </select>
            </div>
            {editing === "new" && choices.length > 0 ? (
              <div className="flex flex-col gap-1">
                <Label htmlFor="ai-discovered">Fill from provider list</Label>
                <select
                  id="ai-discovered"
                  className="h-9 min-w-0 rounded-md border bg-background px-2 text-sm"
                  value={choices.some((model) => model.modelId === draft.modelId) ? draft.modelId : ""}
                  onChange={(event) => {
                    const model = choices.find((choice) => choice.modelId === event.target.value);
                    if (model) setDraft(toDraft(model));
                  }}
                >
                  <option value="">Choose one of {choices.length} models</option>
                  {choices.map((model) => (
                    <option key={model.modelId} value={model.modelId}>
                      {model.displayName}
                      {model.inputRate != null && model.outputRate != null ? ` ($${model.inputRate} / $${model.outputRate})` : " (no price)"}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            {(
              [
                ["modelId", "Model ID"],
                ["displayName", "Display name"],
                ["description", "Description"],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="flex flex-col gap-1">
                <Label htmlFor={`ai-${key}`}>{label}</Label>
                <Input
                  id={`ai-${key}`}
                  value={draft[key]}
                  required={key !== "description"}
                  disabled={key === "modelId" && editing !== "new"}
                  onChange={(event) => set({ [key]: event.target.value })}
                />
              </div>
            ))}
            {NUMBER_FIELDS.map(([key, label]) => (
              <div key={key} className="flex flex-col gap-1">
                <Label htmlFor={`ai-${key}`}>{label}</Label>
                <Input
                  id={`ai-${key}`}
                  type="number"
                  min="0"
                  step={key.endsWith("Rate") ? "any" : "1"}
                  required={!key.startsWith("cache")}
                  value={draft[key]}
                  onChange={(event) => set({ [key]: event.target.value })}
                />
              </div>
            ))}
            <div className="flex flex-wrap gap-4 sm:col-span-2">
              {FLAGS.map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={draft[key]} onChange={(event) => set({ [key]: event.target.checked })} />
                  {label}
                </label>
              ))}
            </div>
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" disabled={save.isPending}>
                Save model
              </Button>
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : null}
        {catalog.data?.models.map((model) => (
          <div key={model.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
            <div className="min-w-0">
              <p className="font-medium">
                {model.displayName}{" "}
                <span className="text-sm font-normal text-muted-foreground">{AI_PROVIDER_LABELS[model.provider]}</span>
              </p>
              <p className="text-sm text-muted-foreground">
                ${model.inputRate} in / ${model.outputRate} out · {model.enabled ? "Enabled" : "Disabled"}
                {model.isDefault ? " · Default" : ""}
                {model.childAllowed ? " · Children" : ""}
                {readsLabel(model)}
              </p>
              <p className="text-xs text-muted-foreground">
                {model.modelId} · rates from {model.ratesSource}
                {model.ratesUpdatedAt ? ` on ${new Date(model.ratesUpdatedAt).toLocaleDateString()}` : ""}
              </p>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => open(model)}>
                Edit
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => save.mutate({ id: model.id, body: { enabled: !model.enabled } })}
              >
                {model.enabled ? "Disable" : "Enable"}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => remove.mutate(model.id)}>
                Delete
              </Button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
