import { PersonAvatar } from "@/components/person-avatar";

export const MEAL_DRAG_TYPE = "application/x-family-meal";
export const mealSelectClass = "h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm";

export function mealErrorMessage(caught: unknown, fallback: string) {
  return caught instanceof Error && caught.message ? caught.message : fallback;
}

export function MealAvatar({ name, image, color }: { name: string; image?: string | null; color?: string | null }) {
  const label = `Suggested by ${name || "a family member"}`;
  return <PersonAvatar name={name} image={image} color={color} role="img" aria-label={label} title={label} />;
}
