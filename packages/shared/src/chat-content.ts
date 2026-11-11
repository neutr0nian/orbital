export type ChatNode = {
  type: string;
  text?: string;
  attrs?: {
    id?: string;
    label?: string;
    level?: number;
    start?: number;
    checked?: boolean;
    href?: string;
    language?: string | null;
    src?: string;
    alt?: string;
  };
  marks?: { type: string; attrs?: { href: string } }[];
  content?: ChatNode[];
};
export type ChatDocument = ChatNode & { type: "doc" };
const allowed = new Set([
  "doc",
  "image",
  "chatMention",
  "paragraph",
  "text",
  "heading",
  "bulletList",
  "orderedList",
  "listItem",
  "taskList",
  "taskItem",
  "blockquote",
  "codeBlock",
  "horizontalRule",
  "hardBreak",
]);
const markTypes = new Set([
  "bold",
  "italic",
  "underline",
  "strike",
  "code",
  "link",
]);
export function safeChatLink(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    return ["https:", "http:", "mailto:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}
/** Normalize an allowlisted document; never accept executable HTML or arbitrary attributes. */
export function parseChatDocument(input: unknown): ChatDocument {
  let count = 0;
  function read(value: unknown, depth: number): ChatNode {
    if (++count > 1000 || depth > 16 || !value || typeof value !== "object")
      throw new Error("Invalid message formatting.");
    const node = value as Record<string, unknown>;
    if (
      typeof node.type !== "string" ||
      !allowed.has(node.type) ||
      (depth > 0 && node.type === "doc")
    )
      throw new Error("Unsupported message block.");
    const result: ChatNode = { type: node.type };
    if (node.type === "text") {
      if (
        typeof node.text !== "string" ||
        !node.text.length ||
        node.text.length > 10000
      )
        throw new Error("Invalid message text.");
      result.text = node.text;
    }
    const attrs = node.attrs as Record<string, unknown> | undefined;
    if (node.type === "chatMention") {
      if (
        typeof attrs?.id !== "string" ||
        (attrs.id !== "team" && !/^[a-zA-Z0-9_-]{1,128}$/.test(attrs.id)) ||
        typeof attrs.label !== "string" ||
        !attrs.label.trim() ||
        attrs.label.length > 100
      )
        throw new Error("Invalid mention.");
      result.attrs = { id: attrs.id, label: attrs.label.trim() };
    }
    if (node.type === "image") {
      if (
        typeof attrs?.src !== "string" ||
        !/^\/api\/images\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
          attrs.src,
        )
      )
        throw Error("Invalid image reference.");
      result.attrs = {
        src: attrs.src,
        alt: typeof attrs.alt === "string" ? attrs.alt.slice(0, 200) : "Image",
      };
    }
    if (node.type === "heading")
      result.attrs = {
        level: [1, 2, 3].includes(Number(attrs?.level))
          ? Number(attrs?.level)
          : 2,
      };
    if (node.type === "orderedList")
      result.attrs = {
        start:
          Number.isInteger(attrs?.start) &&
          Number(attrs?.start) > 0 &&
          Number(attrs?.start) <= 10000
            ? Number(attrs?.start)
            : 1,
      };
    if (node.type === "taskItem")
      result.attrs = { checked: attrs?.checked === true };
    if (node.type === "codeBlock") result.attrs = { language: null };
    if (node.marks !== undefined) {
      if (
        node.type !== "text" ||
        !Array.isArray(node.marks) ||
        node.marks.length > 6
      )
        throw new Error("Invalid message marks.");
      result.marks = node.marks.map(
        (mark: { type?: unknown; attrs?: { href?: unknown } }) => {
          if (
            !mark ||
            typeof mark.type !== "string" ||
            !markTypes.has(mark.type)
          )
            throw new Error("Unsupported message format.");
          if (mark.type === "link") {
            if (!safeChatLink(mark.attrs?.href))
              throw new Error("Use an http, https or mailto link.");
            return { type: mark.type, attrs: { href: mark.attrs.href } };
          }
          return { type: mark.type };
        },
      );
    }
    if (node.content !== undefined) {
      if (
        ["text", "horizontalRule", "hardBreak"].includes(node.type) ||
        !Array.isArray(node.content)
      )
        throw new Error("Invalid message blocks.");
      result.content = node.content.map((child) => read(child, depth + 1));
    }
    return result;
  }
  const doc = read(input, 0);
  if (doc.type !== "doc" || !doc.content?.length)
    throw new Error("Invalid message document.");
  const text = chatDocumentText(doc).trim();
  if (!text || text.length > 10000)
    throw new Error("Messages must contain 1–10,000 characters.");
  return doc as ChatDocument;
}
export function chatDocumentText(node: ChatNode): string {
  if (node.type === "image") return `[Image: ${node.attrs?.alt ?? "Image"}]`;
  if (node.type === "text") return node.text ?? "";
  if (node.type === "chatMention") return `@${node.attrs?.label ?? ""}`;
  if (node.type === "hardBreak") return "\n";
  const separator = [
    "doc",
    "bulletList",
    "orderedList",
    "taskList",
    "listItem",
    "taskItem",
    "blockquote",
  ].includes(node.type)
    ? "\n"
    : "";
  return (node.content ?? []).map(chatDocumentText).join(separator);
}

export function chatMentions(node: ChatNode): ChatNode[] {
  return [
    ...(node.type === "chatMention" ? [node] : []),
    ...(node.content ?? []).flatMap(chatMentions),
  ];
}
