import { McpServer } from "@modelcontextprotocol/server";
import type { ToolRegistry } from "@/server/tools/registry";

export const AGENT_RULES_URI = "family://agent-rules";

export function createRegistryServer(registry: ToolRegistry, rules: string, child = false) {
  const server = new McpServer(
    { name: "family", version: "0.2.0" },
    {
      instructions: child
        ? `This account belongs to a child. Follow the section "When the user is a child".\n\n${rules}`
        : rules,
    },
  );
  server.registerResource(
    "agent-rules",
    AGENT_RULES_URI,
    { title: "Family agent rules", description: "How agents should use the Family tools.", mimeType: "text/markdown" },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: rules }] }),
  );
  for (const tool of registry.tools) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.input,
        annotations: {
          readOnlyHint: tool.risk === "read",
          destructiveHint: tool.risk === "destroy",
          openWorldHint: tool.name === "favorites_set_item_image" || tool.name === "recipes_import_preview",
        },
        _meta: { "family/group": tool.group, "family/risk": tool.risk, "family/confirmWhen": tool.confirmWhen ?? [] },
      },
      async (args: unknown) => {
        const result = await registry.call(tool.name, args);
        return result.ok
          ? { content: [{ type: "text" as const, text: JSON.stringify(result.data) }], structuredContent: result.data }
          : { isError: true, content: [{ type: "text" as const, text: result.error }] };
      },
    );
  }
  return server;
}
