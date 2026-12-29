export type Operator = "+" | "-" | "*" | "/";

export type CalculatorState = {
  display: string;
  stored: number | null;
  operator: Operator | null;
  /** The next digit starts a new number. */
  fresh: boolean;
};

export const INITIAL_CALCULATOR: CalculatorState = { display: "0", stored: null, operator: null, fresh: true };
const ERROR: CalculatorState = { ...INITIAL_CALCULATOR, display: "Error" };

function format(value: number) {
  return Number.isFinite(value) ? String(Number(value.toPrecision(12))) : "Error";
}

function compute(a: number, operator: Operator, b: number) {
  if (operator === "+") return a + b;
  if (operator === "-") return a - b;
  if (operator === "*") return a * b;
  return b === 0 ? Number.NaN : a / b;
}

const isOperator = (key: string): key is Operator => ["+", "-", "*", "/"].includes(key);

/** Applies one key: digits, ".", operators, "=", "clear", "back", "negate", or "%". */
export function press(previous: CalculatorState, key: string): CalculatorState {
  if (key === "clear") return INITIAL_CALCULATOR;
  const state = previous.display === "Error" ? INITIAL_CALCULATOR : previous;
  const value = Number(state.display);

  if (/^\d$/.test(key)) {
    if (state.fresh || state.display === "0") return { ...state, display: key, fresh: false };
    return state.display.replace(/[-.]/g, "").length >= 12 ? state : { ...state, display: state.display + key };
  }
  if (key === ".") {
    if (state.fresh) return { ...state, display: "0.", fresh: false };
    return state.display.includes(".") ? state : { ...state, display: `${state.display}.` };
  }
  if (key === "back") {
    if (state.fresh) return state;
    const next = state.display.slice(0, -1);
    return { ...state, display: next === "" || next === "-" ? "0" : next };
  }
  if (key === "negate") {
    if (state.fresh && state.operator) return state;
    return value === 0 ? state : { ...state, display: format(-value) };
  }
  if (key === "%") {
    // 200 + 10% adds 20, as on most pocket calculators.
    const relative = state.stored !== null && (state.operator === "+" || state.operator === "-");
    return { ...state, display: format(((relative ? state.stored! : 1) * value) / 100), fresh: false };
  }
  if (isOperator(key) || key === "=") {
    const pending = state.operator && state.stored !== null && !state.fresh;
    const result = pending ? format(compute(state.stored!, state.operator!, value)) : state.display;
    if (result === "Error") return ERROR;
    return key === "="
      ? { display: result, stored: null, operator: null, fresh: true }
      : { display: result, stored: Number(result), operator: key, fresh: true };
  }
  return previous;
}

export function keyFromKeyboard(key: string): string | null {
  if (/^[\d.+\-*/%=]$/.test(key)) return key;
  if (key === "Enter") return "=";
  if (key === "Backspace") return "back";
  if (key === "Escape" || key === "Delete") return "clear";
  return null;
}
