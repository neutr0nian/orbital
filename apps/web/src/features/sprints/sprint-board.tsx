import { Plus } from "lucide-react";
import { ProfileAvatar } from "@/components/profile-avatar";
import { TicketPriorityBadge } from "@/components/ticket-priority-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  statusLabels,
  ticketStatuses,
  type SprintState,
  type Ticket,
} from "./api";

type BoardProps = {
  items: Ticket[];
  members: SprintState["members"];
  pending: boolean;
  onMove: (ticket: Ticket, status: Ticket["status"]) => void;
  onOpen: (id: string) => void;
  onCreate: (status: Ticket["status"]) => void;
};
/** Presentation and drag/drop only. Queries, conflicts and mutations belong to the workspace. */
export function SprintBoard({
  items,
  members,
  pending,
  onMove,
  onOpen,
  onCreate,
}: BoardProps) {
  const people = new Map(members.map((member) => [member.id, member]));
  return (
    <div className="flex min-h-0 flex-1 items-stretch gap-4 overflow-x-auto overflow-y-hidden pb-1">
      {ticketStatuses
        .filter((status) => status !== "backlog")
        .map((status) => {
          const tickets = items.filter((ticket) => ticket.status === status);
          return (
            <section
              key={status}
              aria-label={statusLabels[status]}
              className="flex min-h-0 w-64 min-w-64 flex-1 flex-col gap-3 overflow-hidden rounded-lg border bg-muted/30 p-3"
              onDragOver={(event) => {
                if (!pending) event.preventDefault();
              }}
              onDrop={(event) => {
                event.preventDefault();
                const ticket = items.find(
                  (item) =>
                    item.id === event.dataTransfer.getData("text/plain"),
                );
                if (ticket && !pending) onMove(ticket, status);
              }}
            >
              <div className="flex shrink-0 items-center justify-between gap-2">
                <h2 className="type-label">
                  {statusLabels[status]}{" "}
                  <span className="type-caption ml-1 text-muted-foreground">
                    {tickets.length}
                  </span>
                </h2>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Add ticket to ${statusLabels[status]}`}
                  onClick={() => onCreate(status)}
                >
                  <Plus />
                </Button>
              </div>
              <div
                className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain"
                tabIndex={0}
                aria-label={`${statusLabels[status]} tickets`}
              >
                {tickets.map((ticket) => (
                  <BoardTicket
                    key={ticket.id}
                    ticket={ticket}
                    assignee={
                      ticket.assigneeId
                        ? people.get(ticket.assigneeId)
                        : undefined
                    }
                    pending={pending}
                    onOpen={onOpen}
                  />
                ))}
                {!tickets.length && (
                  <p className="type-caption py-6 text-center text-muted-foreground">
                    No tickets
                  </p>
                )}
              </div>
            </section>
          );
        })}
    </div>
  );
}
function BoardTicket({
  ticket,
  assignee,
  pending,
  onOpen,
}: {
  ticket: Ticket;
  assignee?: SprintState["members"][number];
  pending: boolean;
  onOpen: (id: string) => void;
}) {
  return (
    <article
      draggable={!pending}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", ticket.id);
        event.dataTransfer.effectAllowed = "move";
      }}
      className="cursor-grab space-y-3 rounded-lg border bg-card p-3 transition-colors hover:bg-accent/30 focus-within:bg-accent/30 active:cursor-grabbing"
    >
      <p className="type-caption text-muted-foreground">ORB-{ticket.number}</p>
      <div className="flex items-start gap-2">
        <button
          className="type-label min-w-0 flex-1 cursor-grab break-words text-left hover:underline focus-visible:outline-2 focus-visible:outline-ring active:cursor-grabbing"
          onClick={() => onOpen(ticket.id)}
        >
          {ticket.title}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{ticket.type}</Badge>
        <TicketPriorityBadge priority={ticket.priority} />
        {ticket.points !== null && (
          <span className="type-caption text-muted-foreground">
            {ticket.points} pts
          </span>
        )}
      </div>
      <div className="flex min-w-0 items-center gap-2">
        {ticket.assigneeId && (
          <ProfileAvatar
            name={assignee?.name ?? "Former member"}
            image={assignee?.image}
            size="sm"
          />
        )}
        <span className="type-caption truncate text-muted-foreground">
          {assignee?.name ??
            (ticket.assigneeId ? "Former member" : "Unassigned")}
        </span>
      </div>
    </article>
  );
}
