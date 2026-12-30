"use client";

import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  BoldIcon,
  Heading2Icon,
  ItalicIcon,
  ListIcon,
  ListOrderedIcon,
  QuoteIcon,
  Redo2Icon,
  StrikethroughIcon,
  Undo2Icon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { bioToEditorHtml, sanitizeBioHtml } from "@/lib/sanitize-bio";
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

export function BiographyEditor({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (html: string) => void;
}) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        code: false,
        codeBlock: false,
        horizontalRule: false,
      }),
    ],
    content: bioToEditorHtml(value),
    editorProps: {
      attributes: {
        id,
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "Biography",
        class: "biography-content min-h-48 px-3 py-2 text-sm outline-none",
      },
    },
    onUpdate: ({ editor: current }) => {
      onChange(sanitizeBioHtml(current.getHTML()));
    },
  });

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
    <div className="overflow-hidden rounded-lg border border-input dark:bg-field">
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
        <ToolbarButton label="Undo" onClick={() => editor?.chain().focus().undo().run()}>
          <Undo2Icon aria-hidden />
        </ToolbarButton>
        <ToolbarButton label="Redo" onClick={() => editor?.chain().focus().redo().run()}>
          <Redo2Icon aria-hidden />
        </ToolbarButton>
      </div>
      <EditorContent editor={editor} className={cn(!editor ? "min-h-48" : "")} />
    </div>
  );
}
