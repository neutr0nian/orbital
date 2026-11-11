import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Link } from "@tanstack/react-router";
import { useAccess } from "./access-gate";

/** Keeps guest limits discoverable without crowding the workspace header. */
export function GuestAccessBadge() {
  const { data } = useAccess();
  if (data?.kind !== "guest") return null;
  const expires = new Date(data.expiresAt).toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const orbRemaining = Math.max(
    0,
    data.limits.orbMessages - data.usage.orbMessages,
  );
  const pagesRemaining = Math.max(0, data.limits.pages - data.usage.pages);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            to="/settings"
            className="inline-flex rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            aria-label={`Guest access. ${orbRemaining} Orb messages and ${pagesRemaining} Pages remaining. Expires ${expires}. View settings.`}
          />
        }
      >
        <Badge variant="outline" className="cursor-pointer hover:bg-accent">
          Guest
          <span className="hidden sm:inline">
            {" "}
            · {orbRemaining} Orb messages left
          </span>
        </Badge>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-xs">
        <div className="space-y-1">
          <p>Guest access until {expires}</p>
          <p>
            {Math.max(0, data.limits.orbChats - data.usage.orbChats)} Orb chats
            · {orbRemaining} Orb messages · {pagesRemaining} Pages remaining
          </p>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
