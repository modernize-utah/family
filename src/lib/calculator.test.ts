import { INITIAL_CALCULATOR, keyFromKeyboard, press } from "@/lib/calculator";

const run = (keys: string) => keys.split(" ").reduce(press, INITIAL_CALCULATOR).display;

it.each([
  ["1 2 + 3 =", "15"],
  ["2 + 3 * 4 =", "20"],
  [". 1 + . 2 =", "0.3"],
  ["9 - * 2 =", "18"],
  ["5 / 0 =", "Error"],
  ["5 / 0 = 7", "7"],
  ["2 0 0 + 1 0 % =", "220"],
  ["4 negate back", "0"],
  ["1 2 3 back clear", "0"],
  ["1 . . 5", "1.5"],
  ["2 + 2 = 3", "3"],
])("%s shows %s", (keys, expected) => expect(run(keys)).toBe(expected));

it("maps keyboard keys", () => {
  expect(keyFromKeyboard("Enter")).toBe("=");
  expect(keyFromKeyboard("a")).toBeNull();
});
