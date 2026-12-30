import { PersonAvatar } from "@/components/person-avatar";

export const MEAL_DRAG_TYPE = "application/x-family-meal";
export const mealSelectClass = "h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm";

export function mealErrorMessage(caught: unknown, fallback: string) {
  return caught instanceof Error && caught.message ? caught.message : fallback;
}

export const mealRowClass = "flex min-h-12 items-center gap-2 rounded-lg border px-2 py-1.5 text-sm transition-colors has-[>button:focus-visible]:ring-2 has-[>button:focus-visible]:ring-ring has-[>div>button:focus-visible]:ring-2 has-[>div>button:focus-visible]:ring-ring";
export const mealRowSelectedClass = "border-solid border-primary bg-primary/10";
export const mealEmptyClass = "rounded-lg border border-dashed px-3 py-4 text-sm text-muted-foreground";

export function MealAvatar({ name, image, color }: { name: string; image?: string | null; color?: string | null }) {
  const label = `Suggested by ${name || "a family member"}`;
  return (
    <PersonAvatar
      name={name}
      image={image}
      color={color}
      borderWidth={2}
      className="size-6 text-[0.625rem]"
      role="img"
      aria-label={label}
      title={label}
    />
  );
}
