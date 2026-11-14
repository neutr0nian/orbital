import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useDemo } from "./store";
import { Button } from "@/components/ui/button";
import { SlashCommands, isSlashMenuOpen } from "@/features/pages/block-menu";
import Image from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import {
  ArrowUp,
  CaseSensitive,
  Bold,
  Heading1,
  Heading2,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import "./prototype.css";

/** Local editor: shares block commands with Pages, never uploads to the API. */
export function DemoEditor({
  initial = "",
  label,
  onChange,
  onSend,
  disabled = false,
}: {
  initial?: string;
  label: string;
  onChange?: (html: string) => void;
  onSend?: (html: string, text: string) => void;
  disabled?: boolean;
}) {
  const file = useRef<HTMLInputElement>(null);
  const { data } = useDemo();
  const [resource, setResource] = useState<"page" | "ticket" | null>(null);
  const [query, setQuery] = useState("");
  const [formatting, setFormatting] = useState(!onSend);
  const [empty, setEmpty] = useState(!initial || initial === "<p></p>");
  const [error, setError] = useState("");
  const submitRef = useRef<() => void>(() => {});
  const sendEnabled = useRef(!!onSend);
  sendEnabled.current = !!onSend;
  const editorRef = useRef<ReturnType<typeof useEditor>>(null);
  const editor = useEditor({
    extensions: [
      StarterKit,
      Image.configure({ allowBase64: true }),
      TaskList,
      TaskItem.configure({ nested: true }),
      SlashCommands.configure({
        onImage: () => file.current?.click(),
        images: true,
        onResource: setResource,
      }),
    ],
    content: initial,
    editorProps: {
      handleKeyDown: (_view, event) => {
        const current = editorRef.current;
        if (
          sendEnabled.current &&
          current &&
          !isSlashMenuOpen(current) &&
          event.key === "Enter" &&
          !event.shiftKey &&
          !event.isComposing
        ) {
          event.preventDefault();
          submitRef.current();
          return true;
        }
        return false;
      },
      attributes: {
        "aria-label": label,
        class: "demo-editor-content",
        role: "textbox",
        "aria-multiline": "true",
      },
    },
    onUpdate: ({ editor: current }) => {
      setEmpty(current.isEmpty);
      onChange?.(current.getHTML());
    },
  });
  editorRef.current = editor;
  const plainParagraph = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      !!current &&
      current.state.doc.childCount === 1 &&
      current.state.doc.firstChild?.type.name === "paragraph",
  });
  useEffect(() => {
    editor?.setEditable(!disabled);
  }, [editor, disabled]);
  const insert = async (files: File[]) => {
    for (const image of files) {
      if (
        !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(
          image.type,
        ) ||
        image.size > 1_000_000
      ) {
        setError(
          "Choose a PNG, JPEG, WebP or GIF under 1 MB for this browser-only demo.",
        );
        continue;
      }
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(image);
      });
      editor?.chain().focus().setImage({ src: data, alt: image.name }).run();
      setError("");
    }
  };
  const submit = () => {
    if (!editor || editor.isEmpty || disabled) return;
    onSend?.(editor.getHTML(), editor.getText());
    editor.commands.clearContent();
  };
  submitRef.current = submit;
  const tools = (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Bold"
        onClick={() => editor?.chain().focus().toggleBold().run()}
      >
        <Bold />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Italic"
        onClick={() => editor?.chain().focus().toggleItalic().run()}
      >
        <Italic />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Heading 1"
        onClick={() =>
          editor?.chain().focus().toggleHeading({ level: 1 }).run()
        }
      >
        <Heading1 />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Heading 2"
        onClick={() =>
          editor?.chain().focus().toggleHeading({ level: 2 }).run()
        }
      >
        <Heading2 />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Bullet list"
        onClick={() => editor?.chain().focus().toggleBulletList().run()}
      >
        <List />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Numbered list"
        onClick={() => editor?.chain().focus().toggleOrderedList().run()}
      >
        <ListOrdered />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Add image"
        onClick={() => file.current?.click()}
      >
        <ImagePlus />
      </Button>
    </>
  );
  return (
    <div
      className={`demo-editor ${onSend ? "demo-composer" : ""}`}
      onPaste={(event) => {
        const files = Array.from(event.clipboardData.files);
        if (files.length) {
          event.preventDefault();
          void insert(files);
        }
      }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) event.preventDefault();
      }}
      onDrop={(event) => {
        if (event.dataTransfer.files.length) {
          event.preventDefault();
          void insert(Array.from(event.dataTransfer.files));
        }
      }}
    >
      {formatting && (
        <div className="flex flex-wrap gap-0.5 border-b p-1">{tools}</div>
      )}
      {editor && (
        <BubbleMenu editor={editor}>
          <div className="flex rounded-lg border bg-popover shadow-sm">
            {tools}
          </div>
        </BubbleMenu>
      )}
      <div className="relative">
        <EditorContent editor={editor} />
        {onSend && empty && plainParagraph && (
          <span aria-hidden="true" className="demo-composer-placeholder">
            {label === "Message Orb"
              ? "Ask Orb anything…"
              : label.includes("thread")
                ? "Reply in thread…"
                : "Write a message…"}
          </span>
        )}
      </div>
      <Dialog
        open={!!resource}
        onOpenChange={(open) => {
          if (!open) setResource(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Insert {resource === "page" ? "Page" : "ticket"}
            </DialogTitle>
          </DialogHeader>
          <Input
            aria-label="Find resource"
            placeholder="Search by title…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className="max-h-64 space-y-1 overflow-y-auto">
            {(resource === "page"
              ? data.pages.map((item) => ({
                  id: item.id,
                  title: item.title,
                  space: "pages",
                  view: "all",
                }))
              : data.tickets.map((item) => ({
                  id: item.id,
                  title: `${item.key} · ${item.title}`,
                  space: "sprints",
                  view: "tickets",
                }))
            )
              .filter((item) =>
                item.title.toLowerCase().includes(query.toLowerCase()),
              )
              .map((item) => (
                <Button
                  key={item.id}
                  variant="ghost"
                  className="w-full justify-start"
                  onClick={() => {
                    editor
                      ?.chain()
                      .focus()
                      .insertContent({
                        type: "text",
                        text: item.title,
                        marks: [
                          {
                            type: "link",
                            attrs: {
                              href: `/demo#space=${item.space}&view=${item.view}&item=${item.id}`,
                            },
                          },
                        ],
                      })
                      .run();
                    setResource(null);
                    setQuery("");
                  }}
                >
                  {item.title}
                </Button>
              ))}
          </div>
        </DialogContent>
      </Dialog>
      <input
        ref={file}
        hidden
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={(event) => {
          void insert(Array.from(event.target.files || []));
          event.target.value = "";
        }}
      />
      {error && (
        <p role="alert" className="p-2 text-destructive">
          {error}
        </p>
      )}
      {onSend && (
        <div className="flex items-center justify-between px-2 pb-2">
          <span className="type-caption text-muted-foreground">
            / for blocks · Shift+Enter for a new line
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Formatting options"
              aria-pressed={formatting}
              onClick={() => setFormatting(!formatting)}
            >
              <CaseSensitive />
            </Button>
            <Button
              size="icon-sm"
              disabled={disabled}
              aria-label="Send message"
              onClick={submit}
            >
              <ArrowUp />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
