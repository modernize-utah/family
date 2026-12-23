import { CredentialsPanel } from "@/components/credentials-panel";
import { NotesPanel } from "@/components/notes-panel";

export const instant = false;

export default function AppPage() {
  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">Workspace</h1>
        <p className="text-sm text-muted-foreground">
          Notes stay inside this tenant. Issue a JWT or an API key for <code>/api/v1</code>. Family
          pages use that same API.
        </p>
      </div>
      <CredentialsPanel />
      <NotesPanel />
    </>
  );
}
