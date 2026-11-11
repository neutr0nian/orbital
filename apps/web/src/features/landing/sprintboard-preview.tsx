import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { useContext } from "react";

import { ProfileAvatar } from "@/components/profile-avatar";
import { TicketStatusBadge } from "@/features/sprints/ticket-status-badge";

import { PreviewStep } from "./demo-context";

export function SprintBoardPreview() {
  const step = useContext(PreviewStep);
  const phase = step ?? 7;
  const movingStatus =
    phase < 3 ? "planned" : phase < 6 ? "in_progress" : "review";
  const tickets = [
    {
      key: "ORB-024",
      title: "Build the first-project checklist",
      status: movingStatus,
      person: "Alex",
      type: "story",
      priority: "high",
      points: 3,
    },
    {
      key: "ORB-025",
      title: "Write the welcome guide",
      status: "planned",
      person: "Maya",
      type: "task",
      priority: "medium",
      points: 2,
    },
    {
      key: "ORB-026",
      title: "Polish the first-run experience",
      status: "in_progress",
      person: "Alex",
      type: "task",
      priority: "medium",
      points: 3,
    },
    {
      key: "ORB-023",
      title: "Review the onboarding brief",
      status: "done",
      person: "Maya",
      type: "task",
      priority: "medium",
      points: 2,
    },
  ];
  return (
    <div className="showcase-window demo-sprint-preview">
      <header className="demo-board-heading">
        <div>
          <h4 className="type-section-title">Board</h4>
          <p className="type-caption text-muted-foreground">
            Move tickets through your Team’s workflow.
          </p>
        </div>
        <Button size="sm">
          <Plus />
          New ticket
        </Button>
      </header>
      <div className="demo-board-filters">
        <Badge variant="outline">Launch crew</Badge>
        <Badge variant="outline">Sprint 04</Badge>
        <span className="type-caption text-muted-foreground">4 tickets</span>
      </div>
      <div className="demo-board-viewport">
        <div className="demo-board-columns" data-focus={phase >= 3}>
          {(
            [
              ["planned", "Planned"],
              ["in_progress", "In progress"],
              ["review", "Review"],
              ["done", "Done"],
            ] as const
          ).map(([status, label]) => (
            <section key={status} className="demo-board-column">
              <header>
                <span>
                  {label}{" "}
                  <span className="text-muted-foreground">
                    {tickets.filter((t) => t.status === status).length}
                  </span>
                </span>
                <Plus className="size-3.5" />
              </header>
              <div className="demo-board-tickets">
                {tickets
                  .filter((t) => t.status === status)
                  .map((ticket) => (
                    <article
                      key={ticket.key}
                      className="space-y-3 rounded-lg border bg-card p-3"
                    >
                      <p className="type-caption text-muted-foreground">
                        {ticket.key}
                      </p>
                      <p className="type-label">{ticket.title}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline">{ticket.type}</Badge>
                        <span className="type-caption text-muted-foreground">
                          {ticket.priority}
                        </span>
                        <span className="type-caption text-muted-foreground">
                          {ticket.points} pts
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <ProfileAvatar
                          name={ticket.person}
                          image={
                            ticket.person === "Alex"
                              ? "/avatars/planet.svg"
                              : "/avatars/rocket.svg"
                          }
                          size="sm"
                        />
                        <span className="type-caption text-muted-foreground">
                          {ticket.person}
                        </span>
                      </div>
                    </article>
                  ))}
              </div>
            </section>
          ))}
        </div>
      </div>
      <div className="demo-board-update">
        <span className="type-caption text-muted-foreground">
          ORB-024 · First-project checklist
        </span>
        <TicketStatusBadge status={movingStatus} />
      </div>
    </div>
  );
}
