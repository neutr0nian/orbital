import { Link } from "@tanstack/react-router";
import {
  safeChatLink,
  type ChatDocument,
  type ChatNode,
} from "@teamspace/shared";
import { createElement, type ReactNode } from "react";
import "./chat-rich.css";
function MessageLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  const url = new URL(href);
  if (url.origin === window.location.origin) {
    const page = url.pathname.match(
      /^\/pages\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i,
    );
    if (page)
      return (
        <Link
          to="/pages/$pageId"
          params={{ pageId: page[1] }}
          onClick={(event) => event.stopPropagation()}
        >
          {children}
        </Link>
      );
    if (url.pathname === "/sprints/tickets")
      return (
        <Link
          to="/sprints/tickets"
          search={{
            team: url.searchParams.get("team") ?? undefined,
            q: url.searchParams.get("q") ?? undefined,
          }}
          onClick={(event) => event.stopPropagation()}
        >
          {children}
        </Link>
      );
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(event) => event.stopPropagation()}
    >
      {children}
    </a>
  );
}
function render(node: ChatNode, index: number): ReactNode {
  if (node.type === "image")
    return node.attrs?.src &&
      /^\/api\/images\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
        node.attrs.src,
      ) ? (
      <img
        key={index}
        src={node.attrs.src}
        alt={node.attrs.alt ?? "Image"}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="max-h-96 max-w-full rounded-lg border object-contain"
      />
    ) : null;
  if (node.type === "text") {
    let text: ReactNode = node.text;
    for (const mark of node.marks ?? []) {
      if (mark.type === "link" && safeChatLink(mark.attrs?.href))
        text = (
          <MessageLink key={index} href={mark.attrs.href}>
            {text}
          </MessageLink>
        );
      else {
        const tag = (
          {
            bold: "strong",
            italic: "em",
            underline: "u",
            strike: "s",
            code: "code",
          } as Record<string, string>
        )[mark.type];
        if (tag) text = createElement(tag, { key: index }, text);
      }
    }
    return text;
  }
  if (node.type === "chatMention")
    return (
      <span key={index} className="rounded bg-accent/50 px-1 font-medium">
        @{node.attrs?.label}
      </span>
    );
  const children = node.content?.map(render);
  if (node.type === "taskItem")
    return (
      <li key={index} data-type="taskItem">
        <input
          type="checkbox"
          checked={!!node.attrs?.checked}
          disabled
          aria-label={
            node.attrs?.checked ? "Completed task" : "Incomplete task"
          }
        />
        <div>{children}</div>
      </li>
    );
  if (node.type === "codeBlock")
    return (
      <pre key={index}>
        <code>{children}</code>
      </pre>
    );
  const tag = (
    {
      doc: "div",
      paragraph: "p",
      bulletList: "ul",
      orderedList: "ol",
      listItem: "li",
      taskList: "ul",
      blockquote: "blockquote",
      horizontalRule: "hr",
      hardBreak: "br",
      heading: `h${node.attrs?.level ?? 2}`,
    } as Record<string, string>
  )[node.type];
  return tag
    ? createElement(
        tag,
        {
          key: index,
          ...(node.type === "taskList" ? { "data-type": "taskList" } : {}),
          ...(node.type === "orderedList"
            ? { start: node.attrs?.start ?? 1 }
            : {}),
        },
        ...(["hr", "br"].includes(tag) ? [] : (children ?? [])),
      )
    : null;
}
export function RichMessage({
  content,
  body,
}: {
  content?: ChatDocument | null;
  body: string;
}) {
  return content ? (
    <div className="chat-rich type-body">{render(content, 0)}</div>
  ) : (
    <p className="type-body whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
      {body}
    </p>
  );
}
