import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

export const MEAL_DRAG_TYPE = "application/x-family-meal";
export const mealSelectClass = "h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm";

export function mealErrorMessage(caught: unknown, fallback: string) {
  return caught instanceof Error && caught.message ? caught.message : fallback;
}

export function MealAvatar({ name, image }: { name: string; image?: string | null }) {
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?";
  const label = `Suggested by ${name || "a family member"}`;
  return (
    <Avatar role="img" aria-label={label} title={label}>
      {image ? <AvatarImage src={image} alt="" draggable={false} /> : null}
      <AvatarFallback aria-hidden>{initials}</AvatarFallback>
    </Avatar>
  );
}
