"use client";

import { useReducer, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { INITIAL_CALCULATOR, keyFromKeyboard, press } from "@/lib/calculator";

const KEYS: Array<[key: string, label: string, name?: string]> = [
  ["clear", "C", "Clear"], ["negate", "±", "Change sign"], ["%", "%", "Percent"], ["/", "÷", "Divide"],
  ["7", "7"], ["8", "8"], ["9", "9"], ["*", "×", "Multiply"],
  ["4", "4"], ["5", "5"], ["6", "6"], ["-", "−", "Subtract"],
  ["1", "1"], ["2", "2"], ["3", "3"], ["+", "+", "Add"],
  ["0", "0"], [".", ".", "Decimal point"], ["=", "=", "Equals"],
];

export default function CalculatorWidget() {
  const [state, send] = useReducer(press, INITIAL_CALCULATOR);

  function onKeyDown(event: KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = keyFromKeyboard(event.key);
    if (key) {
      event.preventDefault();
      send(key);
    }
  }

  return (
    <div role="group" aria-label="Calculator keypad" tabIndex={0} onKeyDown={onKeyDown} className="flex min-h-0 flex-1 flex-col gap-2 px-3 pb-3 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
      <output aria-live="polite" className="shrink-0 truncate rounded-md bg-muted px-2 py-1.5 text-right text-xl font-medium tabular-nums">
        {state.display}
      </output>
      <div className="grid min-h-0 flex-1 grid-cols-4 grid-rows-5 gap-1.5">
        {KEYS.map(([key, label, name]) => (
          <Button
            key={key}
            type="button"
            aria-label={name ?? label}
            variant={key === "=" || (state.fresh && state.operator === key) ? "default" : /^\d$|^\.$/.test(key) ? "outline" : "secondary"}
            className={`h-full min-h-0 px-0 ${key === "0" ? "col-span-2" : ""}`}
            onClick={() => send(key)}
          >
            {label}
          </Button>
        ))}
      </div>
    </div>
  );
}
