export const PROFILE_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

export const PROFILE_COLORS = [
  { name: "Red", value: "#dc2626" },
  { name: "Orange", value: "#f97316" },
  { name: "Yellow", value: "#facc15" },
  { name: "Green", value: "#15803d" },
  { name: "Teal", value: "#0f766e" },
  { name: "Blue", value: "#2563eb" },
  { name: "Purple", value: "#9333ea" },
  { name: "Pink", value: "#db2777" },
] as const;

/** Up to two initials, skipping emoji and other symbols in a name. */
export function initialsFrom(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part.match(/[\p{L}\p{N}]/u)?.[0] ?? "")
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/** A valid profile color in lowercase #rrggbb form, or null. */
export function profileColorOrNull(value: string | null | undefined): string | null {
  return value && PROFILE_COLOR_PATTERN.test(value) ? value.toLowerCase() : null;
}

/** White text when it stays readable on the given color, otherwise black. */
export function textColorOn(color: string): string {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(color.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  // 0.3 is the point where white text reaches a 3:1 contrast ratio.
  return luminance > 0.3 ? "#000000" : "#ffffff";
}
