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

export function errorMessage(error: Error) {
  try {
    const parsed = JSON.parse(error.message) as { error?: unknown };
    if (typeof parsed.error === "string") return parsed.error;
  } catch {
    // Plain text message.
  }
  return error.message || "Something went wrong. Please try again.";
}
