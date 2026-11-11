import { LoadingSkeleton } from "@/components/loading";
import { OrbIcon } from "@/components/orb-icon";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAssistantEntry } from "@/features/agent/assistant-entry";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { useQueryClient } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import Collaboration from "@tiptap/extension-collaboration";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import {
  Bold,
  Code,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  ListTodo,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import { pagesApi } from "./api";
import { SlashCommands } from "./block-menu";
import { imageTypes, PageImage, uploadImage } from "./editor-images";
type Person = { id: string; name: string; image?: string | null };
type CollaborationSession = { document: Y.Doc; provider: HocuspocusProvider };
export default function LiveEditor({
  id,
  canEdit,
}: {
  id: string;
  canEdit: boolean;
}) {
  const cache = useQueryClient();
  const [collab, setCollab] = useState<CollaborationSession | null>(null);
  const [connected, setConnected] = useState(false);
  const [synced, setSynced] = useState(false);
  const [saved, setSaved] = useState(true);
  const [problem, setProblem] = useState("");
  const [imageUploading, setImageUploading] = useState(false);
  const [people, setPeople] = useState<Person[]>([]);
  useEffect(() => {
    const document = new Y.Doc();
    let disposed = false;
    let persistedVector: string | null = null;
    const checkSaved = () => {
      if (!disposed)
        setSaved(
          persistedVector ===
            JSON.stringify(Array.from(Y.encodeStateVector(document))),
        );
    };
    document.on("update", checkSaved);
    const provider = new HocuspocusProvider({
      url: `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/api/pages/collaboration`,
      name: id,
      document,
      token: "cookie-session",
      onStatus: ({ status }) => {
        if (disposed) return;
        setConnected(status === "connected");
        if (status !== "connected") setSynced(false);
        if (status === "disconnected")
          void cache.invalidateQueries({ queryKey: ["pages", id] });
      },
      onSynced: ({ state }) => {
        if (!disposed && state) {
          setSynced(true);
          checkSaved();
        }
      },
      onAuthenticationFailed: () => {
        if (disposed) return;
        setProblem(
          "Page access is unavailable. Reload to check your permissions.",
        );
        void cache.invalidateQueries({ queryKey: ["pages", id] });
      },
      onStateless: ({ payload }) => {
        if (disposed) return;
        try {
          const data = JSON.parse(payload);
          if (data.type === "presence") setPeople(data.users);
          if (data.type === "save-error") {
            setSaved(false);
            setProblem("Changes could not be saved. Please retry.");
          }
          if (data.type === "persisted") {
            persistedVector = JSON.stringify(data.vector);
            checkSaved();
            setProblem("");
            void cache.invalidateQueries({ queryKey: ["pages", "list"] });
          }
        } catch {
          /* Ignore invalid status messages. */
        }
      },
    });
    setCollab({ document, provider });
    return () => {
      disposed = true;
      provider.destroy();
      document.destroy();
    };
  }, [id, cache]);
  const blocker = useBlocker({
    shouldBlockFn: () =>
      imageUploading || !!collab?.provider.hasUnsyncedChanges,
    enableBeforeUnload: () =>
      imageUploading || !!collab?.provider.hasUnsyncedChanges,
    withResolver: true,
  });
  async function retry() {
    try {
      await pagesApi(`/${id}/flush`, "POST");
      setProblem("");
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Unable to save.");
    }
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-2">
        <div className="flex items-center gap-2">
          <Badge variant="outline">Live collaboration</Badge>
          <span role="status" className="type-caption text-muted-foreground">
            {problem
              ? "Save / access issue"
              : !connected
                ? "Connecting…"
                : !synced
                  ? "Syncing…"
                  : saved
                    ? "Saved"
                    : "Saving…"}
          </span>
        </div>
        <div
          className="flex items-center gap-2"
          aria-label="People on this page"
        >
          {people.map((person) => (
            <ProfileAvatar
              key={person.id}
              showNameOnHover
              name={person.name}
              image={person.image}
              size="sm"
            />
          ))}
          {people.length > 0 && (
            <span className="type-caption text-muted-foreground">
              {people.length} online
            </span>
          )}
        </div>
      </div>
      {problem && (
        <div className="flex items-center gap-3 border-b px-6 py-3">
          <p role="alert" className="type-body text-destructive">
            {problem}
          </p>
          <Button size="sm" variant="outline" onClick={() => void retry()}>
            Retry save
          </Button>
        </div>
      )}
      {collab && synced ? (
        <Editor
          key={id}
          session={collab}
          pageId={id}
          onUploadStateChange={setImageUploading}
          editable={canEdit && connected && !problem}
        />
      ) : (
        <LoadingSkeleton variant="editor" label="Connecting to the page" />
      )}
      <Dialog
        open={blocker.status === "blocked"}
        onOpenChange={(open) => {
          if (!open) blocker.reset?.();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Changes haven’t synced yet</DialogTitle>
            <DialogDescription>
              Stay on this page to finish uploading and syncing, or leave and
              discard unfinished changes.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => blocker.reset?.()}>
              Stay
            </Button>
            <Button variant="destructive" onClick={() => blocker.proceed?.()}>
              Leave page
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
function Editor({
  session,
  editable,
  pageId,
  onUploadStateChange,
}: {
  session: CollaborationSession;
  editable: boolean;
  pageId: string;
  onUploadStateChange: (uploading: boolean) => void;
}) {
  const assistant = useAssistantEntry();
  const fileInput = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [imageError, setImageError] = useState("");
  const upload = useRef<(files: File[], position: number) => void>(() => {});
  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({ undoRedo: false }),
        TaskList,
        TaskItem.configure({ nested: true }),
        PageImage,
        SlashCommands.configure({ onImage: () => fileInput.current?.click() }),
        Collaboration.configure({ document: session.document }),
      ],
      editable,
      editorProps: {
        handlePaste(view, event) {
          const files = Array.from(event.clipboardData?.files ?? []).filter(
            (file) => file.type.startsWith("image/"),
          );
          if (!files.length) return false;
          event.preventDefault();
          upload.current(files, view.state.selection.from);
          return true;
        },
        handleDrop(view, event, moved) {
          if (moved) return false;
          const files = Array.from(event.dataTransfer?.files ?? []).filter(
            (file) => file.type.startsWith("image/"),
          );
          if (!files.length) return false;
          event.preventDefault();
          const position =
            view.posAtCoords({ left: event.clientX, top: event.clientY })
              ?.pos ?? view.state.selection.from;
          upload.current(files, position);
          return true;
        },
        attributes: {
          class: "document-prose min-h-96 outline-none",
          "aria-label": "Page content",
        },
      },
      immediatelyRender: false,
    },
    [session.document],
  );
  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);
  upload.current = (files, position) => {
    if (!editor || !editor.isEditable) return;
    if (busy.current) {
      setImageError(
        "An image upload is already in progress. Please try again after it finishes.",
      );
      return;
    }
    busy.current = true;
    setUploading(true);
    onUploadStateChange(true);
    setImageError("");
    void (async () => {
      try {
        for (const file of files) {
          await uploadImage(editor, pageId, file, position);
          position = editor.state.selection.to;
        }
      } catch (error) {
        setImageError(
          error instanceof Error ? error.message : "Unable to upload image.",
        );
      } finally {
        busy.current = false;
        setUploading(false);
        onUploadStateChange(false);
      }
    })();
  };

  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor?.isActive("bold") ?? false,
      italic: editor?.isActive("italic") ?? false,
      underline: editor?.isActive("underline") ?? false,
      strike: editor?.isActive("strike") ?? false,
      inlineCode: editor?.isActive("code") ?? false,
      task: editor?.isActive("taskList") ?? false,
      h1: editor?.isActive("heading", { level: 1 }) ?? false,
      h2: editor?.isActive("heading", { level: 2 }) ?? false,
      list: editor?.isActive("bulletList") ?? false,
      ordered: editor?.isActive("orderedList") ?? false,
      quote: editor?.isActive("blockquote") ?? false,
      code: editor?.isActive("codeBlock") ?? false,
    }),
  });
  return (
    <>
      <input
        ref={fileInput}
        type="file"
        accept={imageTypes.join(",")}
        hidden
        aria-label="Upload Page image"
        disabled={!editable || uploading}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length && editor)
            upload.current(files, editor.state.selection.from);
        }}
      />
      {editor && (
        <BubbleMenu
          editor={editor}
          updateDelay={100}
          options={{ placement: "top", offset: 8 }}
          shouldShow={({ editor, state }) =>
            editor.isEditable &&
            !state.selection.empty &&
            !!state.doc
              .textBetween(state.selection.from, state.selection.to)
              .trim()
          }
        >
          <div
            role="toolbar"
            aria-label="Selected text formatting"
            className="flex items-center gap-1 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
            onMouseDown={(event) => event.preventDefault()}
          >
            <Button
              size="icon-sm"
              variant={state?.bold ? "secondary" : "ghost"}
              aria-label="Selection bold"
              aria-pressed={state?.bold}
              onClick={() => editor.chain().focus().toggleBold().run()}
            >
              <Bold />
            </Button>
            <Button
              size="icon-sm"
              variant={state?.italic ? "secondary" : "ghost"}
              aria-label="Selection italic"
              aria-pressed={state?.italic}
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
              <Italic />
            </Button>
            <Button
              size="icon-sm"
              variant={state?.underline ? "secondary" : "ghost"}
              aria-label="Selection underline"
              aria-pressed={state?.underline}
              onClick={() => editor.chain().focus().toggleUnderline().run()}
            >
              <Underline />
            </Button>
            <Button
              size="icon-sm"
              variant={state?.strike ? "secondary" : "ghost"}
              aria-label="Selection strikethrough"
              aria-pressed={state?.strike}
              onClick={() => editor.chain().focus().toggleStrike().run()}
            >
              <Strikethrough />
            </Button>
            <Button
              size="icon-sm"
              variant={state?.inlineCode ? "secondary" : "ghost"}
              aria-label="Selection inline code"
              aria-pressed={state?.inlineCode}
              onClick={() => editor.chain().focus().toggleCode().run()}
            >
              <Code />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                assistant.open("", {
                  pageId,
                  selection: editor.state.doc
                    .textBetween(
                      editor.state.selection.from,
                      editor.state.selection.to,
                      "\n",
                    )
                    .slice(0, 4000),
                })
              }
            >
              <OrbIcon />
              Ask Orb
            </Button>
          </div>
        </BubbleMenu>
      )}
      <div
        className="flex shrink-0 flex-wrap items-center gap-1 border-b px-6 py-2"
        role="toolbar"
        aria-label="Page formatting"
      >
        <Button
          size="icon-sm"
          variant={state?.bold ? "secondary" : "ghost"}
          disabled={!editable}
          aria-label="Bold"
          aria-pressed={state?.bold}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <Bold />
        </Button>
        <Button
          size="icon-sm"
          variant={state?.italic ? "secondary" : "ghost"}
          disabled={!editable}
          aria-label="Italic"
          aria-pressed={state?.italic}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <Italic />
        </Button>
        <Button
          size="sm"
          variant={state?.h1 ? "secondary" : "ghost"}
          disabled={!editable}
          aria-pressed={state?.h1}
          onClick={() =>
            editor?.chain().focus().toggleHeading({ level: 1 }).run()
          }
        >
          H1
        </Button>
        <Button
          size="sm"
          variant={state?.h2 ? "secondary" : "ghost"}
          disabled={!editable}
          aria-pressed={state?.h2}
          onClick={() =>
            editor?.chain().focus().toggleHeading({ level: 2 }).run()
          }
        >
          H2
        </Button>
        <Button
          size="icon-sm"
          variant={state?.list ? "secondary" : "ghost"}
          disabled={!editable}
          aria-label="Bullet list"
          aria-pressed={state?.list}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          <List />
        </Button>
        <Button
          size="icon-sm"
          variant={state?.ordered ? "secondary" : "ghost"}
          disabled={!editable}
          aria-label="Numbered list"
          aria-pressed={state?.ordered}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered />
        </Button>
        <Button
          size="icon-sm"
          variant={state?.quote ? "secondary" : "ghost"}
          disabled={!editable}
          aria-label="Quote"
          aria-pressed={state?.quote}
          onClick={() => editor?.chain().focus().toggleBlockquote().run()}
        >
          <Quote />
        </Button>
        <Button
          size="icon-sm"
          variant={state?.code ? "secondary" : "ghost"}
          disabled={!editable}
          aria-label="Code block"
          aria-pressed={state?.code}
          onClick={() => editor?.chain().focus().toggleCodeBlock().run()}
        >
          <Code />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          disabled={!editable}
          aria-label="Undo"
          onClick={() => editor?.chain().focus().undo().run()}
        >
          <Undo2 />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          disabled={!editable}
          aria-label="Redo"
          onClick={() => editor?.chain().focus().redo().run()}
        >
          <Redo2 />
        </Button>
        <Button
          size="icon-sm"
          variant={state?.task ? "secondary" : "ghost"}
          disabled={!editable}
          aria-label="To-do list"
          aria-pressed={state?.task}
          onClick={() => editor?.chain().focus().toggleTaskList().run()}
        >
          <ListTodo />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          disabled={!editable || uploading}
          aria-label="Add image"
          onClick={() => fileInput.current?.click()}
        >
          <ImagePlus />
        </Button>
        {uploading && (
          <span role="status" className="type-caption text-muted-foreground">
            Uploading image…
          </span>
        )}
        {!editable && (
          <span className="type-caption ml-2 text-muted-foreground">
            Read only
          </span>
        )}
      </div>
      {imageError && (
        <p
          role="alert"
          className="type-body border-b px-6 py-2 text-destructive"
        >
          {imageError}
        </p>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-4xl px-6 py-8">
          {editable && editor?.isEmpty && (
            <p className="type-caption mb-3 text-muted-foreground">
              Type / to insert a block, or paste or drop an image.
            </p>
          )}
          <EditorContent editor={editor} />
        </div>
      </div>
    </>
  );
}
