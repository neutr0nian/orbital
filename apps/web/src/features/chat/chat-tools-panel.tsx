import { SidePanel } from "@/components/layout/side-panel";
import { LoadingSkeleton } from "@/components/loading";
import { Button } from "@/components/ui/button";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api, type Message } from "./api";
import { messageDayLabel } from "./message-dates";
import { MessageRow } from "./message-row";
export function ChatToolsPanel({
  id,
  mode,
  onClose,
  onSelect,
}: {
  id: string;
  mode: "pins" | null;
  onClose: () => void;
  onSelect: (message: Message) => void;
}) {
  const [opening, setOpening] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    setError("");
  }, [id, mode]);
  const enabled = !!mode;
  const list = useInfiniteQuery({
    queryKey: ["chat", "find", id, mode],
    enabled,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api<{ messages: Message[]; nextCursor: string | null }>(
        `/conversations/${id}/find?${new URLSearchParams({ pinned: "1", ...(pageParam ? { before: pageParam } : {}) })}`,
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  async function open(message: Message) {
    setOpening(true);
    setError("");
    try {
      const root = message.parentMessageId
        ? await api<Message>(
            `/conversations/${id}/messages/${message.parentMessageId}`,
          )
        : message;
      onClose();
      onSelect(root);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to open thread.");
    } finally {
      setOpening(false);
    }
  }
  const messages = list.data?.pages.flatMap((page) => page.messages) ?? [];
  return (
    <SidePanel
      id={`chat-tools-${id}`}
      title="Starred messages"
      open={!!mode}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      width="26rem"
    >
      <div className="space-y-3 p-3">
        {mode === "pins" && (
          <p className="type-caption text-muted-foreground">
            Starred messages are shared with the current participants of this
            chat.
          </p>
        )}
        {enabled && list.isPending && (
          <LoadingSkeleton variant="chat" label="Loading messages" />
        )}
        {(error || list.error) && (
          <div>
            <p role="alert" className="type-body text-destructive">
              {error || list.error?.message}
            </p>
            <Button variant="outline" onClick={() => void list.refetch()}>
              Retry
            </Button>
          </div>
        )}
        {enabled && !list.isPending && !list.isError && !messages.length && (
          <p className="type-body text-muted-foreground">
            No starred messages found.
          </p>
        )}
        {messages.map((message) => (
          <div key={message.id} className="rounded-lg border bg-card">
            <p className="type-caption px-2 pt-2 text-muted-foreground">
              {messageDayLabel(message.createdAt)}
              {message.parentMessageId ? " · Thread reply" : ""}
            </p>
            <MessageRow
              message={message}
              conversationId={id}
              own={false}
              onReply={opening ? undefined : () => void open(message)}
            />
          </div>
        ))}
        {list.hasNextPage && (
          <Button
            variant="outline"
            className="w-full"
            disabled={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
          >
            Load more
          </Button>
        )}
      </div>
    </SidePanel>
  );
}
