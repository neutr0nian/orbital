import type { AgentMessage } from "./model";
/** A thread keeps the initial request, its answer, and replies under either together. */
export function orbThread(messages: AgentMessage[], selected: string) {
  const selectedMessage = messages.find((message) => message.id === selected);
  let root = selectedMessage?.parent ?? selected;
  const index = messages.findIndex((message) => message.id === root);
  if (index >= 0 && messages[index].author === "orb") {
    for (let i = index - 1; i >= 0; i--) {
      if (!messages[i].parent && messages[i].author === "you") {
        root = messages[i].id;
        break;
      }
    }
  }
  const start = messages.findIndex((message) => message.id === root);
  const exchange = new Set([root]);
  if (start >= 0) {
    for (let i = start + 1; i < messages.length; i++) {
      const message = messages[i];
      if (!message.parent && message.author === "you") break;
      if (!message.parent) exchange.add(message.id);
    }
  }
  return {
    root,
    messages: messages.filter(
      (message) =>
        exchange.has(message.id) ||
        (message.parent && exchange.has(message.parent)),
    ),
  };
}
