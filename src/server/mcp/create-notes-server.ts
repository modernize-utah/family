import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Actor } from "@/server/auth/actor";
import type { NotesService } from "@/server/notes/notes-service";

const noteInput = z.object({
  title: z.string(),
  body: z.string().default(""),
});

export function createNotesServer(actor: Actor, notes: NotesService) {
  const server = new McpServer({
    name: "family",
    version: "0.1.0",
  });

  server.registerTool(
    "notes_list",
    {
      title: "List notes",
      description: "List notes for the authenticated tenant only.",
      inputSchema: z.object({}),
    },
    async () => {
      const rows = await notes.list(actor);
      return {
        content: [{ type: "text", text: JSON.stringify({ notes: rows }) }],
        structuredContent: { notes: rows },
      };
    },
  );

  server.registerTool(
    "notes_create",
    {
      title: "Create note",
      description: "Create a note in the authenticated tenant.",
      inputSchema: noteInput,
    },
    async ({ title, body }) => {
      const note = await notes.create(actor, { title, body });
      return {
        content: [{ type: "text", text: JSON.stringify({ note }) }],
        structuredContent: { note },
      };
    },
  );

  return server;
}
