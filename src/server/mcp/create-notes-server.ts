import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Actor } from "@/server/auth/actor";
import type { NotesService } from "@/server/notes/notes-service";

const noteInput = z.object({
  title: z.string().default(""),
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
      description: "List the caller's personal notes.",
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
    "notes_get",
    {
      title: "Get note",
      description: "Read one of the caller's personal notes.",
      inputSchema: z.object({ id: z.string() }),
    },
    async ({ id }) => {
      const note = await notes.get(actor, id);
      return {
        content: [{ type: "text", text: JSON.stringify({ note }) }],
        structuredContent: { note },
      };
    },
  );

  server.registerTool(
    "notes_create",
    {
      title: "Create note",
      description: "Create a personal note.",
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

  server.registerTool(
    "notes_update",
    {
      title: "Update note",
      description: "Replace a personal note's title and markdown body.",
      inputSchema: noteInput.extend({ id: z.string() }),
    },
    async ({ id, title, body }) => {
      const note = await notes.update(actor, id, { title, body });
      return {
        content: [{ type: "text", text: JSON.stringify({ note }) }],
        structuredContent: { note },
      };
    },
  );

  server.registerTool(
    "notes_delete",
    {
      title: "Delete note",
      description: "Delete a personal note.",
      inputSchema: z.object({ id: z.string() }),
    },
    async ({ id }) => {
      await notes.remove(actor, id);
      return {
        content: [{ type: "text", text: JSON.stringify({ deleted: true }) }],
        structuredContent: { deleted: true },
      };
    },
  );

  return server;
}
