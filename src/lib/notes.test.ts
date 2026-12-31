import { noteTitle, sanitizeNoteMarkdown } from "@/lib/notes";

describe("notes helpers", () => {
  it("shows Untitled when the title is empty", () => {
    expect(noteTitle({ title: "  " })).toBe("Untitled");
  });

  it("keeps images that belong to the note and drops others", () => {
    const body = "See ![ok](/api/v1/notes/note_1/images/img_1) and ![no](/api/v1/notes/note_2/images/img_2)";
    expect(sanitizeNoteMarkdown("note_1", body)).toBe("See ![ok](/api/v1/notes/note_1/images/img_1) and no");
  });
});
