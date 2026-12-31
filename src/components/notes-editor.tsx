"use client";

import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import Image from "@tiptap/extension-image";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import {
  BoldIcon,
  Heading2Icon,
  ImageIcon,
  ItalicIcon,
  ListIcon,
  ListOrderedIcon,
  QuoteIcon,
  Redo2Icon,
  StrikethroughIcon,
  Undo2Icon,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function ToolbarButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button type="button" variant={active ? "secondary" : "ghost"} size="icon-sm" aria-label={label} onClick={onClick}>
      {children}
    </Button>
  );
}

export function NotesEditor({
  id,
  value,
  onChange,
  onImage,
}: {
  id: string;
  value: string;
  onChange: (markdown: string) => void;
  onImage: (file: File) => Promise<string | null>;
}) {
  const onImageRef = useRef(onImage);
  const fileRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<Editor | null>(null);

  useEffect(() => {
    onImageRef.current = onImage;
  }, [onImage]);

  async function insertImage(file: File) {
    const src = await onImageRef.current(file);
    if (src) {
      editorRef.current?.chain().focus().setImage({ src, alt: file.name }).run();
    }
  }

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        code: false,
        codeBlock: false,
        horizontalRule: false,
      }),
      Image.configure({ allowBase64: false }),
      Markdown,
    ],
    content: value,
    contentType: "markdown",
    editorProps: {
      attributes: {
        id,
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "Note",
        class: "note-content min-h-64 px-3 py-2 text-sm outline-none",
      },
      handlePaste: (_view, event) => {
        const file = [...(event.clipboardData?.files ?? [])].find((item) => item.type.startsWith("image/"));
        if (!file) {
          return false;
        }
        event.preventDefault();
        void insertImage(file);
        return true;
      },
      handleDrop: (_view, event) => {
        const file = [...(event.dataTransfer?.files ?? [])].find((item) => item.type.startsWith("image/"));
        if (!file) {
          return false;
        }
        event.preventDefault();
        void insertImage(file);
        return true;
      },
    },
    onUpdate: ({ editor: current }) => {
      onChange(current.getMarkdown());
    },
  });
  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  const marks = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      if (!current) {
        return null;
      }
      return {
        bold: current.isActive("bold"),
        italic: current.isActive("italic"),
        strike: current.isActive("strike"),
        h2: current.isActive("heading", { level: 2 }),
        bullet: current.isActive("bulletList"),
        ordered: current.isActive("orderedList"),
        quote: current.isActive("blockquote"),
      };
    },
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-input dark:bg-field">
      <div className="flex flex-wrap gap-1 border-b bg-muted/40 p-1">
        <ToolbarButton label="Bold" active={marks?.bold} onClick={() => editor?.chain().focus().toggleBold().run()}>
          <BoldIcon aria-hidden />
        </ToolbarButton>
        <ToolbarButton label="Italic" active={marks?.italic} onClick={() => editor?.chain().focus().toggleItalic().run()}>
          <ItalicIcon aria-hidden />
        </ToolbarButton>
        <ToolbarButton
          label="Strikethrough"
          active={marks?.strike}
          onClick={() => editor?.chain().focus().toggleStrike().run()}
        >
          <StrikethroughIcon aria-hidden />
        </ToolbarButton>
        <ToolbarButton
          label="Heading"
          active={marks?.h2}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          <Heading2Icon aria-hidden />
        </ToolbarButton>
        <ToolbarButton
          label="Bullet list"
          active={marks?.bullet}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          <ListIcon aria-hidden />
        </ToolbarButton>
        <ToolbarButton
          label="Numbered list"
          active={marks?.ordered}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        >
          <ListOrderedIcon aria-hidden />
        </ToolbarButton>
        <ToolbarButton
          label="Quote"
          active={marks?.quote}
          onClick={() => editor?.chain().focus().toggleBlockquote().run()}
        >
          <QuoteIcon aria-hidden />
        </ToolbarButton>
        <ToolbarButton label="Insert image" onClick={() => fileRef.current?.click()}>
          <ImageIcon aria-hidden />
        </ToolbarButton>
        <ToolbarButton label="Undo" onClick={() => editor?.chain().focus().undo().run()}>
          <Undo2Icon aria-hidden />
        </ToolbarButton>
        <ToolbarButton label="Redo" onClick={() => editor?.chain().focus().redo().run()}>
          <Redo2Icon aria-hidden />
        </ToolbarButton>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) {
              void insertImage(file);
            }
          }}
        />
      </div>
      <EditorContent editor={editor} className={cn("min-h-0 flex-1 overflow-y-auto", !editor ? "min-h-64" : "")} />
    </div>
  );
}
