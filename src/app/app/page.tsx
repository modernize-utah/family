import { CredentialsPanel } from "@/components/credentials-panel";
import { NotesPanel } from "@/components/notes-panel";

export const instant = false;

export default function AppPage() {
  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">Workspace</h1>
        <p className="text-sm text-muted-foreground">
          Notes stay inside this tenant. Issue a JWT for the HTTP API, or an API key for the API and
          MCP.
        </p>
      </div>
      <CredentialsPanel />
      <NotesPanel />
    </>
  );
}
