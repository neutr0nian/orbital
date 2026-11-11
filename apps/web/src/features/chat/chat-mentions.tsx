import { OrbAvatar } from "@/components/orb-icon";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Node, mergeAttributes, type Editor } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { ReactRenderer } from "@tiptap/react";
import Suggestion, {
  exitSuggestion,
  type SuggestionProps,
} from "@tiptap/suggestion";
import { Users } from "lucide-react";
import { forwardRef, useEffect, useImperativeHandle, useState } from "react";
import { api } from "./api";
type Person = {
  id: string;
  label: string;
  image: string | null;
  email: string;
};
type Props = SuggestionProps<Person, Person>;
type Handle = { key: (event: KeyboardEvent) => boolean };
const key = new PluginKey("chat-mentions");
const PeopleMenu = forwardRef<Handle, Props>((props, ref) => {
  const [selected, setSelected] = useState(0);
  useEffect(() => setSelected(0), [props.query]);
  useImperativeHandle(
    ref,
    () => ({
      key(event) {
        if (!props.items.length) return false;
        if (["ArrowUp", "ArrowDown"].includes(event.key)) {
          setSelected(
            (value) =>
              (value +
                (event.key === "ArrowDown" ? 1 : -1) +
                props.items.length) %
              props.items.length,
          );
          return true;
        }
        if (event.key === "Enter") {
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
      aria-label="Mention a participant"
      className="max-h-72 w-72 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
    >
      {!props.items.length && (
        <p className="type-body p-3 text-muted-foreground">
          No matching participants.
        </p>
      )}
      {props.items.map((person, i) => (
        <button
          type="button"
          key={person.id}
          role="option"
          aria-selected={selected === i}
          className={`flex w-full items-center gap-2 rounded-md p-2 text-left hover:bg-accent ${selected === i ? "bg-accent" : ""}`}
          onMouseDown={(e) => e.preventDefault()}
          onMouseEnter={() => setSelected(i)}
          onClick={() => props.command(person)}
        >
          {person.id === "team" ? (
            <Users className="m-2 size-4" />
          ) : person.id === "orbital" ? (
            <OrbAvatar />
          ) : (
            <ProfileAvatar name={person.label} image={person.image} />
          )}
          <span className="min-w-0">
            <span className="type-label block truncate">@{person.label}</span>
            <span className="type-caption block truncate text-muted-foreground">
              {person.email}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
});
export const ChatMentions = Node.create<{ conversationId: string }>({
  name: "chatMention",
  group: "inline",
  inline: true,
  atom: true,
  marks: "",
  addOptions() {
    return { conversationId: "" };
  },
  addAttributes() {
    return { id: { default: null }, label: { default: null } };
  },
  parseHTML() {
    return [
      {
        tag: "span[data-chat-mention]",
        getAttrs: (element) => ({
          id: element.getAttribute("data-id"),
          label: element.getAttribute("data-label"),
        }),
      },
    ];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-chat-mention": "",
        "data-id": node.attrs.id,
        "data-label": node.attrs.label,
        class: "rounded bg-accent/50 px-1 font-medium",
      }),
      `@${node.attrs.label}`,
    ];
  },
  renderText({ node }) {
    return `@${node.attrs.label}`;
  },
  addProseMirrorPlugins() {
    const conversationId = this.options.conversationId;
    return [
      Suggestion<Person, Person>({
        editor: this.editor,
        pluginKey: key,
        char: "@",
        allowSpaces: false,
        allow: ({ editor }) =>
          editor.isEditable && !editor.isActive("codeBlock"),
        items: async ({ query }) => {
          try {
            return await api<Person[]>(
              `/conversations/${conversationId}/mention-options?q=${encodeURIComponent(query)}`,
            );
          } catch {
            return [];
          }
        },
        command: ({ editor, range, props }) => {
          editor
            .chain()
            .focus()
            .insertContentAt(range, [
              {
                type: "chatMention",
                attrs: { id: props.id, label: props.label },
              },
              { type: "text", text: " " },
            ])
            .run();
        },
        render: () => {
          let component: ReactRenderer<Handle, Props> | undefined,
            latest: Props | undefined,
            observer: ResizeObserver | undefined;
          function position() {
            const rect = latest?.clientRect?.();
            if (!rect || !component) return;
            const e = component.element as HTMLElement,
              height = Math.min(e.scrollHeight, 288);
            Object.assign(e.style, {
              position: "fixed",
              zIndex: "70",
              left: `${Math.max(8, Math.min(rect.left, innerWidth - 296))}px`,
              top: `${innerHeight - rect.bottom >= Math.min(height, 160) ? rect.bottom + 6 : Math.max(8, rect.top - height - 6)}px`,
            });
          }
          return {
            onStart: (props) => {
              latest = props;
              component = new ReactRenderer(PeopleMenu, {
                props,
                editor: props.editor,
              });
              document.body.appendChild(component.element);
              observer = new ResizeObserver(position);
              observer.observe(component.element);
              window.addEventListener("resize", position);
              window.addEventListener("scroll", position, true);
              position();
            },
            onUpdate: (props) => {
              latest = props;
              component?.updateProps(props);
              position();
            },
            onKeyDown: ({ event, view }) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                exitSuggestion(view, key);
                return true;
              }
              return component?.ref?.key(event) ?? false;
            },
            onExit: () => {
              observer?.disconnect();
              window.removeEventListener("resize", position);
              window.removeEventListener("scroll", position, true);
              component?.element.remove();
              component?.destroy();
            },
          };
        },
      }),
    ];
  },
});
export function isMentionMenuOpen(editor: Editor) {
  return !!key.getState(editor.state)?.active;
}
