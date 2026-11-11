import { mergeAttributes, type Editor } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import type { Transaction } from "@tiptap/pm/state";
export type ImageScope = { ticketId?: string; conversationId?: string };
export const contentImageTypes = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
];
const localImage =
  /^\/api\/images\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const ContentImage = Image.extend({
  renderHTML({ HTMLAttributes }) {
    const { src, ...attributes } = HTMLAttributes;
    return [
      "img",
      mergeAttributes(this.options.HTMLAttributes, attributes, {
        ...(typeof src === "string" && localImage.test(src) ? { src } : {}),
        loading: "lazy",
        referrerpolicy: "no-referrer",
      }),
    ];
  },
  parseHTML() {
    return [
      {
        tag: "img[src]",
        getAttrs: (element) =>
          localImage.test((element as HTMLElement).getAttribute("src") ?? "")
            ? null
            : false,
      },
    ];
  },
});
export async function uploadContentImage(
  editor: Editor,
  file: File,
  position: number,
  scope: ImageScope,
  isCurrent: () => boolean = () => true,
) {
  if (!contentImageTypes.includes(file.type) || file.size > 5 * 1024 * 1024)
    throw Error("Choose a PNG, JPEG, WebP or GIF image up to 5 MB.");
  const map = ({ transaction }: { transaction: Transaction }) => {
    position = transaction.mapping.map(position, 1);
  };
  editor.on("transaction", map);
  try {
    const query = new URLSearchParams();
    if (scope.ticketId) query.set("ticketId", scope.ticketId);
    if (scope.conversationId) query.set("conversationId", scope.conversationId);
    const response = await fetch(`/api/images?${query}`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": file.type },
      body: file,
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error ?? "Unable to upload image.");
    if (editor.isDestroyed || !editor.isEditable || !isCurrent())
      throw Error("Editing is no longer available.");
    if (!localImage.test(data.src)) throw Error("Invalid image response.");
    editor
      .chain()
      .focus()
      .insertContentAt(Math.min(position, editor.state.doc.content.size), {
        type: "image",
        attrs: { src: data.src, alt: file.name || "Image" },
      })
      .run();
  } finally {
    editor.off("transaction", map);
  }
}
