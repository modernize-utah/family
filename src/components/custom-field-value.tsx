"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  fieldValueError,
  formatFieldValue,
  parseListValue,
  parseRangeDraft,
  serializeListValue,
  serializeRangeValue,
} from "@/lib/custom-field-values";
import { isListKind, isValueKind, type ValueKind } from "@/server/privacy/constants";

function asKind(kind: string | undefined): ValueKind {
  return kind && isValueKind(kind) ? kind : "short";
}

export function CustomFieldValueDisplay({
  value,
  valueKind,
}: {
  value: string | null | undefined;
  valueKind?: string;
}) {
  const kind = asKind(valueKind);
  if (!value) {
    return <p className="text-sm text-muted-foreground">No value yet.</p>;
  }
  if (isListKind(kind)) {
    const items = parseListValue(value);
    if (items.length === 0) {
      return <p className="text-sm whitespace-pre-wrap">{value}</p>;
    }
    const List = kind === "ordered" ? "ol" : "ul";
    return (
      <List className={`text-sm ${kind === "ordered" ? "list-decimal" : "list-disc"} pl-5`}>
        {items.map((item, index) => (
          <li key={`${item}-${index}`}>{item}</li>
        ))}
      </List>
    );
  }
  return <p className={`text-sm ${kind === "long" ? "whitespace-pre-wrap" : ""}`}>{formatFieldValue(value, kind)}</p>;
}

function ListEditor({
  id,
  kind,
  items,
  onChange,
  onCommit,
}: {
  id?: string;
  kind: "ordered" | "unordered";
  items: string[];
  onChange: (items: string[]) => void;
  onCommit?: (value: string) => void;
}) {
  const [draft, setDraft] = useState("");

  function commit(next: string[]) {
    onChange(next);
    onCommit?.(serializeListValue(next));
  }

  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= items.length) {
      return;
    }
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    commit(next);
  }

  return (
    <div className="flex flex-col gap-2">
      {items.length === 0 ? <p className="text-sm text-muted-foreground">No items yet.</p> : null}
      {kind === "ordered" ? (
        <div className="flex flex-col gap-2">
          {items.map((item, index) => (
            <div key={`${item}-${index}`} className="flex items-center gap-2">
              <span className="w-5 text-sm text-muted-foreground">{index + 1}.</span>
              <Input
                value={item}
                aria-label={`Item ${index + 1}`}
                onChange={(event) => {
                  const next = [...items];
                  next[index] = event.target.value;
                  onChange(next);
                }}
                onBlur={() => onCommit?.(serializeListValue(items))}
              />
              <Button type="button" variant="outline" size="sm" disabled={index === 0} onClick={() => move(index, -1)}>
                Up
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={index === items.length - 1}
                onClick={() => move(index, 1)}
              >
                Down
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => commit(items.filter((_, itemIndex) => itemIndex !== index))}>
                Remove
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item, index) => (
            <li key={`${item}-${index}`} className="flex items-center gap-2">
              <Input
                value={item}
                aria-label={`Item ${index + 1}`}
                onChange={(event) => {
                  const next = [...items];
                  next[index] = event.target.value;
                  onChange(next);
                }}
                onBlur={() => onCommit?.(serializeListValue(items))}
              />
              <Button type="button" variant="outline" size="sm" onClick={() => commit(items.filter((_, itemIndex) => itemIndex !== index))}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-2">
        <Input
          id={id}
          value={draft}
          placeholder="Add an item"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              const next = draft.trim();
              if (!next) {
                return;
              }
              commit([...items, next]);
              setDraft("");
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            const next = draft.trim();
            if (!next) {
              return;
            }
            commit([...items, next]);
            setDraft("");
          }}
        >
          Add item
        </Button>
      </div>
    </div>
  );
}

export function CustomFieldValueInput({
  id,
  value,
  valueKind,
  onChange,
  onCommit,
}: {
  id?: string;
  value: string;
  valueKind?: string;
  onChange: (value: string) => void;
  onCommit?: (value: string) => void;
}) {
  const kind = asKind(valueKind);
  const error = value ? fieldValueError(value, kind) : null;

  if (kind === "long") {
    return (
      <Textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={(event) => onCommit?.(event.target.value)}
      />
    );
  }

  if (kind === "date") {
    return (
      <Input
        id={id}
        type="date"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={(event) => {
          if (!event.target.value || !fieldValueError(event.target.value, "date")) {
            onCommit?.(event.target.value);
          }
        }}
      />
    );
  }

  if (kind === "number") {
    return (
      <div className="flex flex-col gap-1">
        <Input
          id={id}
          type="number"
          step="any"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onBlur={(event) => {
            if (!event.target.value || !fieldValueError(event.target.value, "number")) {
              onCommit?.(event.target.value);
            }
          }}
        />
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </div>
    );
  }

  if (kind === "range") {
    return <RangeEditor id={id} value={value} onChange={onChange} onCommit={onCommit} />;
  }

  if (kind === "ordered" || kind === "unordered") {
    return (
      <ListEditor
        id={id}
        kind={kind}
        items={parseListValue(value)}
        onChange={(items) => onChange(serializeListValue(items, false))}
        onCommit={onCommit}
      />
    );
  }

  return (
    <Input
      id={id}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onBlur={(event) => onCommit?.(event.target.value)}
    />
  );
}

function RangeEditor({
  id,
  value,
  onChange,
  onCommit,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onCommit?: (value: string) => void;
}) {
  const draft = parseRangeDraft(value) ?? { min: "", max: "" };
  const error = value ? fieldValueError(value, "range") : null;

  function commit(next: string) {
    onChange(next);
    if (!next || !fieldValueError(next, "range")) {
      onCommit?.(next);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="number"
          step="any"
          aria-label="Range start"
          placeholder="From"
          value={draft.min}
          onChange={(event) => onChange(serializeRangeValue(event.target.value, draft.max))}
          onBlur={(event) => commit(serializeRangeValue(event.target.value, draft.max))}
        />
        <span className="text-sm text-muted-foreground">to</span>
        <Input
          type="number"
          step="any"
          aria-label="Range end"
          placeholder="To"
          value={draft.max}
          onChange={(event) => onChange(serializeRangeValue(draft.min, event.target.value))}
          onBlur={(event) => commit(serializeRangeValue(draft.min, event.target.value))}
        />
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}
