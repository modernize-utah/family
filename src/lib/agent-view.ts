import { formatIngredient, parseAmount } from "@/lib/recipe-amounts";

/** Collects readable names for IDs seen in tool results, so approvals are understandable. */
export function collectNames(value: unknown, names = new Map<string, string>()): Map<string, string> {
  if (Array.isArray(value)) {
    value.forEach((item) => collectNames(item, names));
  } else if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const person = record.person && typeof record.person === "object" ? (record.person as Record<string, unknown>) : {};
    const label = [record.name, record.title, record.displayName, record.label, record.preferredName, record.givenName, person.displayName, person.givenName].find(
      (item): item is string => typeof item === "string" && item.trim() !== "",
    );
    if (label) {
      for (const key of ["id", "personId", "slug"]) {
        const id = record[key];
        if (typeof id === "string" && (key !== "personId" || !record.id || record.person)) {
          names.set(id, label);
        }
      }
    }
    Object.values(record).forEach((item) => collectNames(item, names));
  }
  return names;
}

export function humanize(key: string) {
  const text = key.replace(/(Ids?|Slug)$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function describeValue(value: unknown, names: Map<string, string>): string {
  if (value === null || value === undefined) return "None";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string") return names.get(value) ?? value;
  if (Array.isArray(value)) return value.map((item) => describeValue(item, names)).join(", ");
  if (typeof value === "object") {
    const entries = Object.entries(value);
    return entries.length === 1 ? describeValue(entries[0][1], names) : entries.map(([k, v]) => `${humanize(k)}: ${describeValue(v, names)}`).join("; ");
  }
  return String(value);
}

export type ApprovalItem = { text: string; details: string[] };
export type ApprovalField = { key: string; label: string } & ({ text: string } | { items: ApprovalItem[]; ordered: boolean });

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isBlank = (value: unknown) => value === null || value === undefined || value === "" || (Array.isArray(value) && !value.length);
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** Bookkeeping inputs the assistant fills in. Approving the card is the person's confirmation. */
const INTERNAL_FIELDS: Record<string, string[]> = { recipes_create: ["confirmed", "sourceToken"] };
const LABELS: Record<string, string> = { baseServings: "Servings", participantPersonIds: "Participants" };
const VISIBILITY_LABELS: Record<string, string> = {
  public: "Public",
  immediate: "Immediate family",
  extended: "Extended family",
  private: "Private",
};
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const INGREDIENT_KEYS = new Set(["name", "amount", "unit", "note"]);

function fieldText(key: string, value: unknown, names: Map<string, string>) {
  if (key === "visibility" && typeof value === "string" && Object.hasOwn(VISIBILITY_LABELS, value)) return VISIBILITY_LABELS[value];
  if (key === "daysOfWeek" && typeof value === "number" && WEEKDAYS[value]) return WEEKDAYS[value];
  return describeValue(value, names);
}

function ingredientText(item: Fields) {
  const name = text(item.name);
  const amount = text(item.amount);
  const unit = text(item.unit);
  const note = text(item.note);
  const parsed = amount ? parseAmount(amount) : null;
  if (amount && !parsed) {
    const line = [amount, unit, name].filter(Boolean).join(" ");
    return note ? `${line}, ${note}` : line;
  }
  return formatIngredient({ name, amount: parsed?.amount ?? null, maxAmount: parsed?.maxAmount ?? null, unit, note });
}

function listItem(tool: string, key: string, item: unknown, names: Map<string, string>): ApprovalItem {
  if (!isFields(item)) return { text: fieldText(key, item, names), details: [] };
  const entries = Object.entries(item);
  if (tool === "recipes_create" && key === "ingredients" && entries.every(([k]) => INGREDIENT_KEYS.has(k))) {
    return { text: ingredientText(item), details: [] };
  }
  if (tool === "visibility_update" && typeof item.field === "string" && entries.length === 2 && "visibility" in item) {
    return { text: `${humanize(item.field)}: ${fieldText("visibility", item.visibility, names)}`, details: [] };
  }
  const lead = ["name", "title", "label"].find((k) => text(item[k]));
  if (!lead) return { text: describeValue(item, names), details: [] };
  const heading = text(item[lead]);
  const details = entries.flatMap(([k, value]) => {
    // An ID inside a named item only ties it to the saved item.
    if (k === lead || k === "id" || isBlank(value)) return [];
    const shown = fieldText(k, value, names);
    return shown === heading ? [] : [`${humanize(k)}: ${shown}`];
  });
  return { text: heading, details };
}

/** Turns a tool's inputs into readable fields for the approval card. */
export function approvalFields(tool: string, input: unknown, names: Map<string, string>): ApprovalField[] {
  if (!isFields(input)) return [];
  const hidden = INTERNAL_FIELDS[tool] ?? [];
  return Object.entries(input)
    .filter(([key]) => !hidden.includes(key))
    .map(([key, value]): ApprovalField => {
      const label = Object.hasOwn(LABELS, key) ? LABELS[key] : humanize(key);
      if (!Array.isArray(value)) return { key, label, text: fieldText(key, value, names) };
      const recipe = tool === "recipes_create";
      // Blank steps are dropped when a recipe is saved.
      const values = recipe && key === "instructions" ? value.filter((step) => typeof step !== "string" || step.trim()) : value;
      if (!values.length) return { key, label, text: key === "daysOfWeek" ? "Every day" : "None" };
      const ordered =
        (recipe && key === "instructions") || key === "participantPersonIds" || (tool.startsWith("favorites_") && key === "likes" && input.kind === "ranked");
      if (values.length === 1 && !isFields(values[0]) && !recipe) return { key, label, text: fieldText(key, values[0], names) };
      return { key, label, ordered, items: values.map((item) => listItem(tool, key, item, names)) };
    });
}

export function errorMessage(error: Error) {
  try {
    const parsed = JSON.parse(error.message) as { error?: unknown };
    if (typeof parsed.error === "string") return parsed.error;
  } catch {
    // Plain text message.
  }
  return error.message || "Something went wrong. Please try again.";
}
