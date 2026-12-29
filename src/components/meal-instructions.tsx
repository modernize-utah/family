import type { MealRuleSet } from "@/server/meals/types";

export function MealInstructions({ ruleSet }: { ruleSet: MealRuleSet | null | undefined }) {
  if (!ruleSet?.instructions) {
    return null;
  }
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-muted px-3 py-2 text-sm">
      <p className="font-medium">{ruleSet.name} instructions</p>
      <p className="break-words whitespace-pre-wrap text-muted-foreground">{ruleSet.instructions}</p>
    </div>
  );
}
