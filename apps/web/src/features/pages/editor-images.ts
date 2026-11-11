import { mergeAttributes, type Editor } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import type { Transaction } from "@tiptap/pm/state";
export const imageTypes = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
];
const localImage = /^\/api\/pages\/[0-9a-f-]{36}\/images\/[0-9a-f-]{36}$/i;
export const PageImage = Image.extend({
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
export async function uploadImage(
  editor: Editor,
  pageId: string,
  file: File,
  at: number,
) {
  if (!imageTypes.includes(file.type))
    throw new Error("Choose a PNG, JPEG, WebP, or GIF image.");
  if (file.size > 5 * 1024 * 1024)
    throw new Error("Images must be 5 MB or smaller.");
  if (!editor.isEditable) throw new Error("The Page is currently read only.");
  let position = at;
  const map = ({ transaction }: { transaction: Transaction }) => {
    position = transaction.mapping.map(position, 1);
  };
  editor.on("transaction", map);
  try {
    const response = await fetch(`/api/pages/${pageId}/images`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": file.type },
      body: file,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Unable to upload image.");
    if (editor.isDestroyed || !editor.isEditable)
      throw new Error(
        "The image uploaded, but the Page became read only before insertion. Try again when editing is available.",
      );
    if (!localImage.test(data.src)) throw new Error("Invalid image response.");
    const inserted = editor
      .chain()
      .focus()
      .insertContentAt(Math.min(position, editor.state.doc.content.size), {
        type: "image",
        attrs: { src: data.src, alt: file.name || "Image" },
      })
      .run();
    if (!inserted)
      throw new Error("Could not insert the image at this position.");
  } finally {
    editor.off("transaction", map);
  }
}
