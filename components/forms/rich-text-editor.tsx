"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Italic, List, ListOrdered } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** Small rich-text field (bold, italic, lists, links). The server sanitises the HTML again. */
export default function RichTextEditor({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (html: string) => void;
}) {
  const t = useTranslations("richText");
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: false, codeBlock: false, horizontalRule: false })],
    content: value,
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        id,
        role: "textbox",
        "aria-label": label,
        "aria-multiline": "true",
        class: "rich-text min-h-28 px-3.5 py-3 outline-none",
      },
    },
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? "" : editor.getHTML()),
  });
  if (!editor) return <div className="min-h-40 rounded-md border border-line-strong" />;
  const tools = [
    {
      key: "bold",
      icon: Bold,
      active: editor.isActive("bold"),
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      key: "italic",
      icon: Italic,
      active: editor.isActive("italic"),
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      key: "bullets",
      icon: List,
      active: editor.isActive("bulletList"),
      run: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      key: "numbers",
      icon: ListOrdered,
      active: editor.isActive("orderedList"),
      run: () => editor.chain().focus().toggleOrderedList().run(),
    },
  ] as const;
  return (
    <div className="rounded-md border border-line-strong bg-white focus-within:border-sky-ink focus-within:shadow-focus">
      <div role="toolbar" aria-label={t("toolbar")} className="flex gap-1 border-b border-line p-1">
        {tools.map(({ key, icon: Icon, active, run }) => (
          <button
            key={key}
            type="button"
            aria-label={t(key)}
            aria-pressed={active}
            onClick={run}
            className={cn(
              "grid size-9 place-items-center rounded-md text-navy-ink hover:bg-paper",
              active && "bg-sky-50",
            )}
          >
            <Icon className="size-4" />
          </button>
        ))}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
