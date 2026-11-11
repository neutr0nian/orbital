import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Conversation } from "./api";
export function PresenceStatus({
  conversation,
}: {
  conversation: Conversation;
}) {
  const state = conversation.presence ?? "offline";
  let seen = "Last seen unavailable";
  if (conversation.lastSeenAt) {
    const date = new Date(conversation.lastSeenAt);
    const minutes = Math.max(
      0,
      Math.floor((Date.now() - date.getTime()) / 60000),
    );
    seen =
      minutes < 1
        ? "Last seen just now"
        : minutes < 60
          ? `Last seen ${minutes} min ago`
          : minutes < 1440
            ? `Last seen ${Math.floor(minutes / 60)} hr ago`
            : `Last seen ${date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`;
  }
  const description =
    state === "online"
      ? "Online"
      : `${state === "away" ? "Away" : "Offline"} · ${seen}`;
  const color =
    state === "online"
      ? "bg-emerald-500"
      : state === "away"
        ? "bg-amber-500"
        : "bg-zinc-400";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            tabIndex={0}
            className="type-caption inline-flex items-center gap-1.5 text-muted-foreground"
            aria-label={description}
          >
            <span
              aria-hidden="true"
              className={`inline-block size-2 shrink-0 rounded-full ${color}`}
            />
            <span>{state === "online" ? "Online" : seen}</span>
          </span>
        }
      />
      <TooltipContent>{description}</TooltipContent>
    </Tooltip>
  );
}
