import { cn } from "@/lib/utils";
import { Extension, type Editor } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { ReactRenderer } from "@tiptap/react";
import Suggestion, {
  exitSuggestion,
  type SuggestionProps,
} from "@tiptap/suggestion";
import {
  Code,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  List,
  ListOrdered,
  ListTodo,
  Minus,
  Quote,
  Ticket,
  Type,
  type LucideIcon,
} from "lucide-react";
import { forwardRef, useEffect, useImperativeHandle, useState } from "react";

type Block = {
  label: string;
  hint: string;
  keywords: string;
  icon: LucideIcon;
  run: (editor: Editor, image: () => void) => void;
};
const blocks: Block[] = [
  {
    label: "Text",
    hint: "Plain paragraph",
    keywords: "paragraph text",
    icon: Type,
    run: (e) => {
      e.chain().focus().setParagraph().run();
    },
  },
  {
    label: "Heading 1",
    hint: "Large heading",
    keywords: "h1 title heading",
    icon: Heading1,
    run: (e) => {
      e.chain().focus().setHeading({ level: 1 }).run();
    },
  },
  {
    label: "Heading 2",
    hint: "Medium heading",
    keywords: "h2 subtitle heading",
    icon: Heading2,
    run: (e) => {
      e.chain().focus().setHeading({ level: 2 }).run();
    },
  },
  {
    label: "Heading 3",
    hint: "Small heading",
    keywords: "h3 heading",
    icon: Heading3,
    run: (e) => {
      e.chain().focus().setHeading({ level: 3 }).run();
    },
  },
  {
    label: "Bulleted list",
    hint: "Unordered items",
    keywords: "bullet unordered list",
    icon: List,
    run: (e) => {
      e.chain().focus().toggleBulletList().run();
    },
  },
  {
    label: "Numbered list",
    hint: "Ordered items",
    keywords: "number ordered list",
    icon: ListOrdered,
    run: (e) => {
      e.chain().focus().toggleOrderedList().run();
    },
  },
  {
    label: "To-do list",
    hint: "Checkable tasks",
    keywords: "task todo check checkbox checklist",
    icon: ListTodo,
    run: (e) => {
      e.chain().focus().toggleTaskList().run();
    },
  },
  {
    label: "Quote",
    hint: "A block quotation",
    keywords: "quote blockquote",
    icon: Quote,
    run: (e) => {
      e.chain().focus().setBlockquote().run();
    },
  },
  {
    label: "Code block",
    hint: "Preformatted code",
    keywords: "code snippet preformatted",
    icon: Code,
    run: (e) => {
      e.chain().focus().setCodeBlock().run();
    },
  },
  {
    label: "Divider",
    hint: "Horizontal line",
    keywords: "divider line separator",
    icon: Minus,
    run: (e) => {
      e.chain().focus().setHorizontalRule().run();
    },
  },
  {
    label: "Image",
    hint: "Upload an image",
    keywords: "image photo picture upload",
    icon: ImagePlus,
    run: (_e, image) => image(),
  },
];
type MenuProps = SuggestionProps<Block, Block>;
type MenuHandle = { key: (event: KeyboardEvent) => boolean };
const BlockMenu = forwardRef<MenuHandle, MenuProps>((props, ref) => {
  const [selected, setSelected] = useState(0);
  useEffect(() => setSelected(0), [props.query]);
  useEffect(() => {
    document
      .getElementById(`block-option-${selected}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  useImperativeHandle(
    ref,
    () => ({
      key(event) {
        if (!props.items.length) return false;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          setSelected(
            (value) =>
              (value +
                (event.key === "ArrowDown" ? 1 : -1) +
                props.items.length) %
              props.items.length,
          );
          return true;
        }
        if (event.key === "Enter" || (event.key === "Tab" && !event.shiftKey)) {
          event.preventDefault();
          props.command(
            props.items[Math.min(selected, props.items.length - 1)],
          );
          return true;
        }
        return false;
      },
    }),
    [props, selected],
  );
  return (
    <div
      role="listbox"
      aria-label="Insert block"
      className="max-h-80 w-72 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
    >
      <p className="type-caption px-2 py-1.5 text-muted-foreground">
        Insert block
      </p>
      {!props.items.length && (
        <p className="type-body px-2 py-3 text-muted-foreground">
          No matching blocks
        </p>
      )}
      {props.items.map((block, index) => (
        <button
          key={block.label}
          id={`block-option-${index}`}
          type="button"
          role="option"
          aria-selected={index === selected}
          className={cn(
            "flex w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-accent",
            index === selected && "bg-accent text-accent-foreground",
          )}
          onMouseDown={(event) => event.preventDefault()}
          onMouseEnter={() => setSelected(index)}
          onClick={() => props.command(block)}
        >
          <block.icon className="size-4 shrink-0" />
          <span>
            <span className="type-label block">{block.label}</span>
            <span className="type-caption block text-muted-foreground">
              {block.hint}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
});
const slashKey = new PluginKey("orbital-slash-command");
export const SlashCommands = Extension.create<{
  onImage: () => void;
  images: boolean;
  onResource?: (type: "page" | "ticket") => void;
}>({
  name: "slashCommands",
  addOptions() {
    return { onImage: () => {}, images: true, onResource: undefined };
  },
  addProseMirrorPlugins() {
    const onImage = this.options.onImage;
    return [
      Suggestion<Block, Block>({
        editor: this.editor,
        pluginKey: slashKey,
        char: "/",
        startOfLine: true,
        allowSpaces: true,
        allow: ({ editor, state }) =>
          editor.isEditable &&
          !editor.isActive("codeBlock") &&
          state.selection.empty,
        items: ({ query }) =>
          [
            ...blocks,
            ...(this.options.onResource
              ? [
                  {
                    label: "Page",
                    hint: "Find and link a Page",
                    keywords: "page document link",
                    icon: FileText,
                    run: () => this.options.onResource?.("page"),
                  },
                  {
                    label: "Ticket",
                    hint: "Find and link a ticket",
                    keywords: "ticket issue link",
                    icon: Ticket,
                    run: () => this.options.onResource?.("ticket"),
                  },
                ]
              : []),
          ].filter(
            (block) =>
              (this.options.images || block.label !== "Image") &&
              `${block.label} ${block.keywords}`
                .toLowerCase()
                .includes(query.toLowerCase()),
          ),
        command: ({ editor, range, props }) => {
          if (!editor.isEditable) return;
          editor.chain().focus().deleteRange(range).run();
          props.run(editor, onImage);
        },
        render: () => {
          let component: ReactRenderer<MenuHandle, MenuProps> | undefined;
          const position = (props: MenuProps) => {
            const rect = props.clientRect?.();
            if (!rect || !component) return;
            const element = component.element as HTMLElement;
            const width = 288;
            const roomBelow = window.innerHeight - rect.bottom - 12;
            const height = Math.min(element.scrollHeight, 320);
            element.style.position = "fixed";
            element.style.zIndex = "60";
            element.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`;
            element.style.top = `${roomBelow >= Math.min(height, 160) ? rect.bottom + 6 : Math.max(8, rect.top - height - 6)}px`;
          };
          let resizeObserver: ResizeObserver | undefined;
          let latest: MenuProps | undefined;
          const reposition = () => {
            if (latest) position(latest);
          };
          return {
            onStart: (props) => {
              latest = props;
              component = new ReactRenderer(BlockMenu, {
                props,
                editor: props.editor,
              });
              document.body.appendChild(component.element);
              resizeObserver = new ResizeObserver(reposition);
              resizeObserver.observe(component.element);
              position(props);
              window.addEventListener("scroll", reposition, true);
              window.addEventListener("resize", reposition);
            },
            onUpdate: (props) => {
              latest = props;
              component?.updateProps(props);
              position(props);
            },
            onKeyDown: ({ event, view }) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                exitSuggestion(view, slashKey);
                return true;
              }
              return component?.ref?.key(event) ?? false;
            },
            onExit: () => {
              resizeObserver?.disconnect();
              window.removeEventListener("scroll", reposition, true);
              window.removeEventListener("resize", reposition);
              component?.element.remove();
              component?.destroy();
              component = undefined;
              latest = undefined;
            },
          };
        },
      }),
    ];
  },
});

export function isSlashMenuOpen(editor: Editor) {
  return !!slashKey.getState(editor.state)?.active;
}
