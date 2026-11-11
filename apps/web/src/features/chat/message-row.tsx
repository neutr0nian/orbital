import { OrbAvatar } from "@/components/orb-icon";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Button } from "@/components/ui/button";
import { SharedAssistantTurn } from "@/features/agent/assistant-turn";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Star as MessageStar, Reply } from "lucide-react";
import type { Message } from "./api";
import { api } from "./api";
import { ChatMessageLayout } from "./chat-layout";
import { RichMessage } from "./rich-message";
export function MessageRow({
  message,
  own,
  onReply,
  conversationId,
  highlighted = false,
  indented = false,
}: {
  message: Message;
  own: boolean;
  onReply?: () => void;
  conversationId?: string;
  highlighted?: boolean;
  indented?: boolean;
}) {
  const cache = useQueryClient();
  const star = useMutation({
    mutationFn: () =>
      api(
        `/conversations/${conversationId}/messages/${message.id}/pin`,
        message.pinned ? "DELETE" : "POST",
      ),
    onSuccess: () => cache.invalidateQueries({ queryKey: ["chat"] }),
  });
  return (
    <ChatMessageLayout
      data-message-id={message.id}
      className={`${indented ? "ml-8 sm:ml-11" : ""} ${highlighted ? "bg-accent/30 ring-1 ring-ring/30" : ""} ${onReply ? "cursor-pointer transition-colors hover:bg-accent/40 focus-within:bg-accent/40" : ""}`}
      onClick={(event) => {
        if (
          (event.target as HTMLElement).closest(
            "a,button,input,textarea,select,summary",
          ) ||
          window.getSelection()?.toString()
        )
          return;
        onReply?.();
      }}
      name={message.authorName}
      own={own}
      date={message.createdAt}
      avatar={
        message.assistantTurnId ? (
          <OrbAvatar />
        ) : (
          <ProfileAvatar
            name={message.authorName}
            image={message.authorImage}
          />
        )
      }
      metadata={
        <>
          {message.assistantActionId && (
            <span className="type-caption text-muted-foreground">via Orb</span>
          )}
          {message.parentMessageId && (
            <span className="type-caption inline-flex items-center gap-1 text-muted-foreground">
              <Reply className="size-3" />
              Thread reply
            </span>
          )}
        </>
      }
      actions={
        <>
          {conversationId && (
            <Button
              variant="ghost"
              size="icon-xs"
              disabled={star.isPending}
              aria-label={message.pinned ? "Unstar message" : "Star message"}
              aria-pressed={!!message.pinned}
              onClick={() => star.mutate()}
              className={
                message.pinned
                  ? "ml-auto"
                  : "ml-auto opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100"
              }
            >
              <MessageStar
                className={`size-3 ${message.pinned ? "fill-current" : ""}`}
              />
            </Button>
          )}
          {onReply && (
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={onReply}
              aria-label={`Reply to ${message.authorName}'s message`}
              title="Reply in thread"
              className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100"
            >
              <Reply className="size-3" />
            </Button>
          )}
        </>
      }
    >
      {message.assistantTurnId ? (
        <SharedAssistantTurn id={message.assistantTurnId} />
      ) : (
        <RichMessage body={message.body} content={message.content} />
      )}
      {onReply && message.replyCount > 0 && (
        <Button variant="link" className="h-auto px-0 py-0.5" onClick={onReply}>
          {message.replyCount} {message.replyCount === 1 ? "reply" : "replies"}
        </Button>
      )}
      {star.error && (
        <p role="alert" className="type-caption text-destructive">
          {star.error.message}
        </p>
      )}
    </ChatMessageLayout>
  );
}
