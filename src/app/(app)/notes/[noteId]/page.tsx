import { NotesPanel } from "@/components/notes-panel";

export const instant = false;

export default async function NotePage({ params }: { params: Promise<{ noteId: string }> }) {
  const { noteId } = await params;
  return <NotesPanel noteId={noteId} />;
}
