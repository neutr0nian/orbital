import { OrbitalLoader } from "@/components/loading";
import { Button } from "@/components/ui/button";
import { SlashCommands, isSlashMenuOpen } from "@/features/pages/block-menu";
import { chatDocumentText, type ChatDocument } from "@teamspace/shared";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import {
  ArrowUp,
  Bold,
  CaseSensitive,
  Code,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Strikethrough,
  Underline,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChatComposerSurface } from "./chat-layout";
import { ChatMentions, isMentionMenuOpen } from "./chat-mentions";
import "./chat-rich.css";
import {
  ContentImage,
  contentImageTypes,
  uploadContentImage,
  type ImageScope,
} from "./content-images";
import { ResourcePicker } from "./resource-picker";
export type ChatDraft = { body: string; content: ChatDocument };
export function ChatComposer({
  reply,
  conversationId,
  pending,
  error,
  resetKey,
  onSend,
  label,
  placeholder,
  draft,
  disabled = false,
  leadingContent,
  footer,
  variant = "message",
  onChange,
  imageScope,
  onUploadingChange,
  autoFocus = false,
}: {
  reply: boolean;
  conversationId?: string;
  pending: boolean;
  error: Error | null;
  resetKey: number;
  onSend: (draft: ChatDraft) => void;
  label?: string;
  placeholder?: string;
  draft?: { id: string; text: string; content?: ChatDocument };
  disabled?: boolean;
  leadingContent?: ReactNode;
  footer?: ReactNode;
  variant?: "message" | "document";
  onChange?: (draft: ChatDraft) => void;
  imageScope?: ImageScope;
  onUploadingChange?: (uploading: boolean) => void;
  autoFocus?: boolean;
}) {
  const composerId = useId();
  const identity = JSON.stringify({
    draftId: draft?.id,
    resetKey,
    conversationId,
    imageScope,
  });
  const identityRef = useRef(identity);
  identityRef.current = identity;
  const [resourceType, setResourceType] = useState<"page" | "ticket" | null>(
    null,
  );
  const [formatting, setFormatting] = useState(false);
  const restoreFocus = useRef(false),
    fileInput = useRef<HTMLInputElement>(null),
    uploadingRef = useRef(false);
  const [uploading, setUploading] = useState(false),
    [imageError, setImageError] = useState("");
  const upload = useRef<(files: File[], position: number) => void>(() => {});
  useEffect(() => {
    onUploadingChange?.(uploading);
  }, [uploading, onUploadingChange]);
  const callbacks = useRef({
    pending: pending || disabled || uploading,
    onSend,
    onChange,
  });
  useEffect(() => {
    callbacks.current = {
      pending: pending || disabled || uploading,
      onSend,
      onChange,
    };
  }, [pending, disabled, uploading, onSend, onChange]);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: false },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      SlashCommands.configure({
        images: true,
        onImage: () => fileInput.current?.click(),
        onResource: setResourceType,
      }),
      ContentImage,
      ...(conversationId ? [ChatMentions.configure({ conversationId })] : []),
    ],
    content: "",
    onUpdate: ({ editor: current }) => {
      const content = current.getJSON() as ChatDocument;
      callbacks.current.onChange?.({
        content,
        body: chatDocumentText(content).trim(),
      });
    },
    editorProps: {
      attributes: {
        id: label
          ? `${label.toLowerCase().replaceAll(" ", "-")}-${composerId}`
          : reply
            ? "thread-reply-body"
            : "message-body",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": label ?? (reply ? "Write a reply" : "Write a message"),
        class: "chat-rich type-body min-h-6 outline-none",
      },
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []).filter((f) =>
          f.type.startsWith("image/"),
        );
        if (!files.length) return false;
        event.preventDefault();
        upload.current(files, editor?.state.selection.from ?? 0);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = Array.from(event.dataTransfer?.files ?? []).filter((f) =>
          f.type.startsWith("image/"),
        );
        if (moved || !files.length) return false;
        event.preventDefault();
        upload.current(
          files,
          view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ??
            view.state.selection.from,
        );
        return true;
      },
      handleKeyDown: (view, event) => {
        if (
          variant === "document" ||
          event.key !== "Enter" ||
          event.shiftKey ||
          event.isComposing ||
          view.composing ||
          !editor ||
          isSlashMenuOpen(editor) ||
          isMentionMenuOpen(editor)
        )
          return false;
        event.preventDefault();
        submit();
        return true;
      },
    },
  });
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      empty: !e || e.isEmpty,
      plainParagraph:
        !!e &&
        e.state.doc.childCount === 1 &&
        e.state.doc.firstChild?.type.name === "paragraph",
      bold: !!e?.isActive("bold"),
      italic: !!e?.isActive("italic"),
      underline: !!e?.isActive("underline"),
      strike: !!e?.isActive("strike"),
      code: !!e?.isActive("code"),
      bullet: !!e?.isActive("bulletList"),
      ordered: !!e?.isActive("orderedList"),
    }),
  });
  useEffect(() => {
    if (!autoFocus || !editor || disabled) return;
    const frame = requestAnimationFrame(() => editor.commands.focus("end"));
    return () => cancelAnimationFrame(frame);
  }, [autoFocus, editor, disabled]);
  useEffect(() => {
    if (!editor) return;
    if (pending) restoreFocus.current = editor.isFocused;
    editor.setEditable(!pending && !disabled);
    if (!pending && restoreFocus.current) {
      restoreFocus.current = false;
      editor.commands.focus("end");
    }
  }, [editor, pending, disabled]);
  useEffect(() => {
    if (resetKey) editor?.commands.clearContent();
  }, [editor, resetKey]);
  useEffect(() => {
    if (!editor || !draft) return;
    editor.commands.setContent(
      draft.content ?? {
        type: "doc",
        content: draft.text.split("\n").map((text) => ({
          type: "paragraph",
          ...(text ? { content: [{ type: "text", text }] } : {}),
        })),
      },
      { emitUpdate: false },
    );
  }, [editor, draft?.id]);
  upload.current = (files, position) => {
    if (!editor || !editor.isEditable || uploadingRef.current) return;
    if (files.length > 8) {
      setImageError("Add at most eight images at a time.");
      return;
    }
    const uploadIdentity = identityRef.current;
    uploadingRef.current = true;
    callbacks.current.pending = true;
    setUploading(true);
    setImageError("");
    void (async () => {
      try {
        for (const file of files) {
          await uploadContentImage(
            editor,
            file,
            position,
            imageScope ?? { conversationId },
            () => identityRef.current === uploadIdentity,
          );
          position = editor.state.selection.to;
        }
      } catch (error) {
        setImageError(
          error instanceof Error ? error.message : "Unable to upload image.",
        );
      } finally {
        uploadingRef.current = false;
        setUploading(false);
      }
    })();
  };
  function submit() {
    if (!editor || editor.isEmpty || callbacks.current.pending) return;
    const content = editor.getJSON() as ChatDocument;
    const body = chatDocumentText(content).trim();
    if (body) callbacks.current.onSend({ body, content });
  }
  const actions = [
    {
      label: "Bold",
      icon: Bold,
      active: state?.bold,
      run: () => editor?.chain().focus().toggleBold().run(),
    },
    {
      label: "Italic",
      icon: Italic,
      active: state?.italic,
      run: () => editor?.chain().focus().toggleItalic().run(),
    },
    {
      label: "Underline",
      icon: Underline,
      active: state?.underline,
      run: () => editor?.chain().focus().toggleUnderline().run(),
    },
    {
      label: "Strikethrough",
      icon: Strikethrough,
      active: state?.strike,
      run: () => editor?.chain().focus().toggleStrike().run(),
    },
    {
      label: "Inline code",
      icon: Code,
      active: state?.code,
      run: () => editor?.chain().focus().toggleCode().run(),
    },
    {
      label: "Bulleted list",
      icon: List,
      active: state?.bullet,
      run: () => editor?.chain().focus().toggleBulletList().run(),
    },
    {
      label: "Numbered list",
      icon: ListOrdered,
      active: state?.ordered,
      run: () => editor?.chain().focus().toggleOrderedList().run(),
    },
  ];
  function tools() {
    return actions.map((action) => (
      <Button
        key={action.label}
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={action.label}
        title={action.label}
        aria-pressed={action.active}
        disabled={pending || disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={action.run}
      >
        <action.icon />
      </Button>
    ));
  }
  const Container = variant === "document" ? "div" : "form";
  return (
    <Container
      className={
        variant === "document"
          ? "min-w-0 space-y-2"
          : "shrink-0 space-y-2 p-4 md:px-6"
      }
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {leadingContent}
      <ChatComposerSurface>
        {(formatting || variant === "document") && (
          <div
            role="toolbar"
            aria-label="Message formatting"
            className="mb-2 flex flex-wrap items-center gap-0.5"
          >
            {tools()}
          </div>
        )}
        <div className="flex items-end gap-2">
          <div className="relative min-w-0 flex-1 px-1 py-1">
            <EditorContent
              editor={editor}
              className={
                variant === "document"
                  ? "min-h-48 max-h-[36rem] overflow-y-auto"
                  : "max-h-48 overflow-y-auto"
              }
            />
            {state?.empty && state.plainParagraph && (
              <span className="type-body pointer-events-none absolute top-1 right-1 left-1 truncate text-muted-foreground">
                {placeholder ??
                  (reply ? "Reply in thread…" : "Write a message…")}
              </span>
            )}
          </div>
          <input
            type="file"
            multiple
            accept={contentImageTypes.join(",")}
            ref={fileInput}
            className="hidden"
            aria-label="Choose images"
            onChange={(e) => {
              const files = Array.from(e.currentTarget.files ?? []);
              e.currentTarget.value = "";
              if (files.length && editor)
                upload.current(files, editor.state.selection.from);
            }}
          />
          <div className="flex shrink-0 items-center gap-2 py-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Upload image"
              disabled={pending || disabled || uploading}
              onClick={() => fileInput.current?.click()}
            >
              {uploading ? (
                <OrbitalLoader className="size-4" label="Uploading image" />
              ) : (
                <ImagePlus />
              )}
            </Button>
            {variant === "message" && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Formatting options"
                aria-expanded={formatting}
                onClick={() => setFormatting(!formatting)}
              >
                <CaseSensitive />
              </Button>
            )}
            {variant === "message" && (
              <Button
                type="submit"
                size="icon-sm"
                aria-label={pending ? "Sending message" : "Send message"}
                disabled={pending || disabled || uploading || state?.empty}
              >
                {pending ? (
                  <OrbitalLoader className="size-4" label="Sending message" />
                ) : (
                  <ArrowUp />
                )}
              </Button>
            )}
          </div>
        </div>
      </ChatComposerSurface>
      {editor && (
        <BubbleMenu
          editor={editor}
          shouldShow={({ editor: e, state: s }) =>
            e.isEditable && !s.selection.empty
          }
        >
          <div
            role="toolbar"
            aria-label="Selected message text formatting"
            className="flex flex-wrap rounded-lg border bg-popover p-1 shadow-md"
          >
            {tools()}
          </div>
        </BubbleMenu>
      )}
      {error && (
        <p role="alert" className="type-caption text-destructive">
          {error.message} Your draft is kept; send again to retry.
        </p>
      )}
      {imageError && (
        <p role="alert" className="type-caption text-destructive">
          {imageError}
        </p>
      )}
      {footer}
      <ResourcePicker
        conversationId={conversationId}
        type={resourceType}
        onClose={() => setResourceType(null)}
        onSelect={(resource) => {
          setResourceType(null);
          editor
            ?.chain()
            .focus()
            .insertContent([
              {
                type: "text",
                text: resource.title,
                marks: [
                  {
                    type: "link",
                    attrs: {
                      href: new URL(resource.href, window.location.origin).href,
                    },
                  },
                ],
              },
              { type: "text", text: " " },
            ])
            .run();
        }}
      />
    </Container>
  );
}
