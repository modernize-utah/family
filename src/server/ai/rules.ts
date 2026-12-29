import { readFileSync } from "node:fs";
import path from "node:path";

let cached: string | null = null;

/** The single source of agent guidance, shared by the in-app agent and MCP clients. */
export function agentRules(): string {
  cached ??= readFileSync(path.join(process.cwd(), "docs", "agent-rules.md"), "utf8");
  return cached;
}
