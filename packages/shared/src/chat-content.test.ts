import { test } from "node:test";
import assert from "node:assert/strict";
import { parseChatDocument, chatDocumentText } from "./chat-content.js";
test("rich messages normalize safe marks and extract plain notification text", () => {
  const parsed = parseChatDocument({
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 2, onclick: "bad" },
        content: [{ type: "text", text: "Plan", marks: [{ type: "bold" }] }],
      },
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "Ship" }] },
            ],
          },
        ],
      },
    ],
  });
  assert.equal(chatDocumentText(parsed), "Plan\nShip");
  assert.deepEqual(parsed.content?.[0].attrs, { level: 2 });
});
test("rich messages reject executable links, unsupported embeds, excessive depth and empty content", () => {
  assert.throws(() =>
    parseChatDocument({
      type: "doc",
      content: [
        {
          type: "text",
          text: "link",
          marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }],
        },
      ],
    }),
  );
  assert.throws(() =>
    parseChatDocument({
      type: "doc",
      content: [{ type: "image", attrs: { src: "https://example.com/a.png" } }],
    }),
  );
  assert.throws(() =>
    parseChatDocument({ type: "doc", content: [{ type: "paragraph" }] }),
  );
  let node: unknown = { type: "text", text: "nested" };
  for (let i = 0; i < 20; i++) node = { type: "blockquote", content: [node] };
  assert.throws(() => parseChatDocument({ type: "doc", content: [node] }));
  assert.throws(() =>
    parseChatDocument({
      type: "doc",
      content: [{ type: "text", text: "a".repeat(10001) }],
    }),
  );
});
