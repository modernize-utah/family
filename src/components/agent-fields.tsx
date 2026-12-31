"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HiOutlineEye, HiOutlineEyeSlash } from "react-icons/hi2";
import { useSecretReveal } from "@/components/secret-reveal";
import type { ResolvedField } from "@/lib/ai";
import { api } from "@/lib/api";
import { formatFieldValue, parseListValue } from "@/lib/custom-field-values";
import { isListKind, isValueKind } from "@/server/privacy/constants";

type Resolution = { unlocked: boolean; fields: Record<string, ResolvedField> };

const resolve = (tokens: string[]) =>
  api<Resolution>("/api/v1/secrets/resolve", { method: "POST", body: JSON.stringify({ tokens }), cache: "no-store" });

/** Kept in memory for the life of the page so revealed secrets are not sent back. */
const seen = new Set<string>();

export function rememberRevealed(value: string) {
  seen.add(value);
}

/** Resolves field tokens in the browser. Values live only in this component state. */
export function useAgentFields(tokens: string[]) {
  const [fields, setFields] = useState<Record<string, ResolvedField | null>>({});
  const [unlocked, setUnlocked] = useState(false);
  const requested = useRef(new Set<string>());
  const key = tokens.join("\n");

  const load = useCallback(async (batch: string[]) => {
    try {
      const result = await resolve(batch);
      setUnlocked(result.unlocked);
      setFields((current) => ({ ...current, ...Object.fromEntries(batch.map((token) => [token, result.fields[token] ?? null])) }));
      return result;
    } catch {
      setFields((current) => ({ ...current, ...Object.fromEntries(batch.map((token) => [token, current[token] ?? null])) }));
      return null;
    }
  }, []);

  useEffect(() => {
    const missing = key.split("\n").filter((token) => token && !requested.current.has(token));
    missing.forEach((token) => requested.current.add(token));
    for (let start = 0; start < missing.length; start += 100) {
      void load(missing.slice(start, start + 100));
    }
  }, [key, load]);

  const remember = useCallback((value: string) => {
    seen.add(value);
    parseListValue(value).forEach((item) => seen.add(item));
  }, []);

  return { fields, unlocked, load, remember, revealedValues: () => [...seen] };
}

export type AgentFields = ReturnType<typeof useAgentFields>;

function display(field: ResolvedField) {
  const kind = isValueKind(field.valueKind) ? field.valueKind : "short";
  if (!field.value) return "(empty)";
  if (isListKind(kind)) {
    const items = parseListValue(field.value);
    return items.length ? items.join(", ") : field.value;
  }
  return formatFieldValue(field.value, kind);
}

export function AgentFieldToken({ token, source }: { token: string; source: AgentFields }) {
  const { revealed, sessionUnlocked, requestReveal, hide, expire } = useSecretReveal();
  const field = source.fields[token];
  const id = field?.fieldId ?? "";
  const wanted = Boolean(field?.secret) && revealed.has(id);
  const { load, remember } = source;
  const value = field?.value ?? null;
  const locked = Boolean(field?.locked);

  useEffect(() => {
    if (!wanted) return;
    if (value !== null) {
      remember(value);
    } else if (locked) {
      void load([token]).then((result) => {
        if (!result?.unlocked) expire(id);
      });
    }
  }, [wanted, value, locked, load, remember, expire, id, token]);

  if (field === undefined) return <span className="text-muted-foreground">…</span>;
  if (field === null) return <span className="text-muted-foreground italic">[unavailable field]</span>;
  if (!field.secret) return <span title={field.label} className="font-medium whitespace-pre-wrap">{display(field)}</span>;

  const shown = wanted && value !== null;
  return (
    <span className="inline-flex max-w-full items-baseline gap-1 rounded-md border bg-muted px-1.5">
      <span className="min-w-0 whitespace-pre-wrap">{shown ? display(field) : "••••••"}</span>
      <button
        type="button"
        className="shrink-0 self-center rounded p-0.5 text-muted-foreground hover:text-foreground"
        aria-label={shown ? `Hide ${field.label}` : `Show ${field.label}`}
        onClick={() => (shown ? hide(id) : requestReveal(id, source.unlocked || sessionUnlocked))}
      >
        {shown ? <HiOutlineEyeSlash className="size-3.5" aria-hidden /> : <HiOutlineEye className="size-3.5" aria-hidden />}
      </button>
    </span>
  );
}
