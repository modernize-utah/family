export type Fraction = { numerator: number; denominator: number };
export type Amount = { amount: Fraction; maxAmount: Fraction | null };

const MAX_AMOUNT = 100_000;
const MAX_DENOMINATOR = 1000;

const UNICODE_FRACTIONS: Record<string, string> = {
  "½": "1/2",
  "⅓": "1/3",
  "⅔": "2/3",
  "¼": "1/4",
  "¾": "3/4",
  "⅕": "1/5",
  "⅖": "2/5",
  "⅗": "3/5",
  "⅘": "4/5",
  "⅙": "1/6",
  "⅚": "5/6",
  "⅛": "1/8",
  "⅜": "3/8",
  "⅝": "5/8",
  "⅞": "7/8",
};

function gcd(a: number, b: number): number {
  return b === 0 ? Math.abs(a) : gcd(b, a % b);
}

export function fraction(numerator: number, denominator = 1): Fraction {
  const divisor = gcd(numerator, denominator) || 1;
  return { numerator: numerator / divisor, denominator: denominator / divisor };
}

export function fractionValue(value: Fraction): number {
  return value.numerator / value.denominator;
}

function add(left: Fraction, right: Fraction): Fraction {
  return fraction(
    left.numerator * right.denominator + right.numerator * left.denominator,
    left.denominator * right.denominator,
  );
}

function parseSingle(text: string): Fraction | null {
  const value = text.trim();
  let result: Fraction | null = null;
  let match: RegExpExecArray | null;
  if ((match = /^(\d+)\s*(?:\s|-|\band\b|\+)\s*(\d+)\s*\/\s*(\d+)$/i.exec(value))) {
    const [whole, top, bottom] = match.slice(1).map(Number);
    if (bottom > 0 && top > 0) {
      result = add(fraction(whole), fraction(top, bottom));
    }
  } else if ((match = /^(\d+)\s*\/\s*(\d+)$/.exec(value))) {
    const [top, bottom] = match.slice(1).map(Number);
    if (bottom > 0) {
      result = fraction(top, bottom);
    }
  } else if ((match = /^(\d*)(?:\.(\d{1,6}))?$/.exec(value)) && (match[1] || match[2])) {
    const decimals = match[2] ?? "";
    result = fraction(Number(`${match[1] || "0"}${decimals}`), 10 ** decimals.length);
  }
  if (!result || result.numerator <= 0 || result.denominator > MAX_DENOMINATOR) {
    return null;
  }
  return fractionValue(result) <= MAX_AMOUNT ? result : null;
}

function clean(text: string): string {
  return text
    .replace(/⁄/g, "/")
    .replace(/[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/g, (char) => ` ${UNICODE_FRACTIONS[char]}`)
    .replace(/[–—−]/g, "-")
    .replace(/(\d),(\d{3})\b/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}

/** Parses "1 1/2", "1-1/2", "1½", "1.5", or a range such as "2-3". Returns null when unreadable. */
export function parseAmount(text: string): Amount | null {
  const value = clean(text);
  if (!value || value.length > 40) {
    return null;
  }
  const single = parseSingle(value);
  if (single) {
    // "1-1/2" is a mixed number, the usual way cookbooks write it.
    return { amount: single, maxAmount: null };
  }
  const separators = [...value.matchAll(/\s*(?:-|\bto\b|\bor\b)\s*/gi)];
  for (const separator of separators) {
    const low = parseSingle(value.slice(0, separator.index));
    const high = parseSingle(value.slice(separator.index + separator[0].length));
    if (low && high && fractionValue(high) > fractionValue(low)) {
      return { amount: low, maxAmount: high };
    }
  }
  return null;
}

export function scaleFraction(value: Fraction, baseServings: number, servings: number): Fraction {
  return fraction(value.numerator * servings, value.denominator * baseServings);
}

/** Exact mixed-number text, used when editing a stored amount. */
export function formatExactFraction(value: Fraction): string {
  const { numerator, denominator } = fraction(value.numerator, value.denominator);
  const whole = Math.floor(numerator / denominator);
  const rest = numerator % denominator;
  if (rest === 0) {
    return String(whole);
  }
  return whole > 0 ? `${whole} ${rest}/${denominator}` : `${rest}/${denominator}`;
}

export function formatExactAmount(amount: Fraction | null, maxAmount: Fraction | null): string {
  if (!amount) {
    return "";
  }
  return maxAmount ? `${formatExactFraction(amount)} to ${formatExactFraction(maxAmount)}` : formatExactFraction(amount);
}

const KITCHEN_DENOMINATORS = new Set([1, 2, 3, 4, 8]);
const KITCHEN_STEPS = [0, 1, 2, 3, 4, 5, 6, 7, 8]
  .map((step) => fraction(step, 8))
  .concat([fraction(1, 3), fraction(2, 3)]);

export type DisplayFraction = { text: string; value: number; approximate: boolean };

function exact(value: Fraction): DisplayFraction {
  return { text: formatExactFraction(value), value: fractionValue(value), approximate: false };
}

function rounded(value: Fraction): DisplayFraction {
  return { text: `≈${formatExactFraction(value)}`, value: fractionValue(value), approximate: true };
}

export function displayFraction(input: Fraction): DisplayFraction {
  const value = fraction(input.numerator, input.denominator);
  if (KITCHEN_DENOMINATORS.has(value.denominator)) {
    return exact(value);
  }
  const total = fractionValue(value);
  if (total < 1 / 8) {
    // Too small for kitchen measures, so keep a finer fraction.
    if (value.denominator <= 32) {
      return exact(value);
    }
    return rounded(fraction(1, Math.round(1 / total)));
  }
  const whole = Math.floor(total);
  const rest = total - whole;
  const nearest = KITCHEN_STEPS.reduce((best, step) =>
    Math.abs(fractionValue(step) - rest) < Math.abs(fractionValue(best) - rest) ? step : best,
  );
  return rounded(add(fraction(whole), nearest));
}

const PLURALS: Array<[string, string]> = [
  ["cup", "cups"],
  ["tablespoon", "tablespoons"],
  ["teaspoon", "teaspoons"],
  ["pound", "pounds"],
  ["ounce", "ounces"],
  ["fluid ounce", "fluid ounces"],
  ["quart", "quarts"],
  ["pint", "pints"],
  ["gallon", "gallons"],
  ["gram", "grams"],
  ["kilogram", "kilograms"],
  ["liter", "liters"],
  ["litre", "litres"],
  ["milliliter", "milliliters"],
  ["millilitre", "millilitres"],
  ["can", "cans"],
  ["jar", "jars"],
  ["bottle", "bottles"],
  ["package", "packages"],
  ["packet", "packets"],
  ["box", "boxes"],
  ["bag", "bags"],
  ["stick", "sticks"],
  ["clove", "cloves"],
  ["slice", "slices"],
  ["piece", "pieces"],
  ["pinch", "pinches"],
  ["dash", "dashes"],
  ["bunch", "bunches"],
  ["head", "heads"],
  ["stalk", "stalks"],
  ["sprig", "sprigs"],
  ["handful", "handfuls"],
  ["drop", "drops"],
  ["loaf", "loaves"],
  ["leaf", "leaves"],
  ["fillet", "fillets"],
  ["container", "containers"],
  ["envelope", "envelopes"],
  ["sheet", "sheets"],
];

const UNIT_FORMS = new Map<string, [string, string]>(
  PLURALS.flatMap((pair) => [
    [pair[0], pair],
    [pair[1], pair],
  ]),
);

/** Adjusts only singular and plural for known units. The unit itself never changes. */
export function unitFor(unit: string, value: number): string {
  const forms = UNIT_FORMS.get(unit.trim().toLowerCase());
  if (!forms) {
    return unit;
  }
  const next = value > 1 ? forms[1] : forms[0];
  const first = unit.trim()[0];
  return first !== first.toLowerCase() ? next[0].toUpperCase() + next.slice(1) : next;
}

export type MeasuredIngredient = {
  name: string;
  amount: Fraction | null;
  maxAmount: Fraction | null;
  unit: string;
  note: string;
};

export function formatMeasure(
  ingredient: Pick<MeasuredIngredient, "amount" | "maxAmount" | "unit">,
  baseServings = 1,
  servings = 1,
): { amount: string; unit: string } {
  if (!ingredient.amount) {
    return { amount: "", unit: ingredient.unit };
  }
  const show = (value: Fraction) =>
    baseServings === servings ? exact(value) : displayFraction(scaleFraction(value, baseServings, servings));
  const low = show(ingredient.amount);
  const high = ingredient.maxAmount ? show(ingredient.maxAmount) : null;
  if (!high || high.text === low.text) {
    return { amount: low.text, unit: unitFor(ingredient.unit, low.value) };
  }
  const approximate = low.approximate || high.approximate;
  const strip = (text: string) => text.replace("≈", "");
  return {
    amount: `${approximate ? "≈" : ""}${strip(low.text)}–${strip(high.text)}`,
    unit: unitFor(ingredient.unit, high.value),
  };
}

export function formatIngredient(ingredient: MeasuredIngredient, baseServings = 1, servings = 1): string {
  const { amount, unit } = formatMeasure(ingredient, baseServings, servings);
  const line = [amount, unit, ingredient.name].filter(Boolean).join(" ");
  return ingredient.note ? `${line}, ${ingredient.note}` : line;
}
