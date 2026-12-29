import type { ToolOutput } from "@/server/tools/types";

const ALWAYS_HIDDEN = /cipher$|^(accessToken|refreshToken|syncToken|watchToken|clientSecret|password|pinHash|tokenNonce|valueCipher|valueText|feedUrl)$/i;
const CHILD_HIDDEN = /([eE]mail|[pP]hone|[uU]serId|[iI]mage|imageUrl)$|^(username|birthDate|address)$/;

const isObject = (value: unknown): value is ToolOutput => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** Custom field objects carry a value alongside secrecy and value kind. */
const isCustomField = (value: ToolOutput) => "value" in value && "secret" in value && "label" in value;

function clean(value: unknown, child: boolean): unknown {
  if (Array.isArray(value)) {
    return value
      .filter((item) => !(child && isObject(item) && item.secret === true && "label" in item))
      .map((item) => clean(item, child));
  }
  if (!isObject(value)) {
    return value;
  }
  const field = isCustomField(value);
  const result: ToolOutput = {};
  for (const [key, inner] of Object.entries(value)) {
    if (inner === undefined || ALWAYS_HIDDEN.test(key) || (field && key === "value") || (child && CHILD_HIDDEN.test(key))) {
      continue;
    }
    result[key] = clean(inner, child);
  }
  return result;
}

/** Last line of defense before tool output reaches a model. */
export function filterToolOutput(output: ToolOutput, child: boolean): ToolOutput {
  return clean(output, child) as ToolOutput;
}
