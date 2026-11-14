import { ArrowUpRight, CheckCircle2, Flag, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TicketStatusBadge } from "@/features/sprints/ticket-status-badge";
import { useState, type ComponentProps } from "react";
import { cn } from "cn";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useDemo } from "./store";
import { type Status } from "./model";

type Destination = { space: string; view: string; selected?: string };
const statusMap: Record<
  Status,
  ComponentProps<typeof TicketStatusBadge>["status"]
> = {
  Backlog: "backlog",
  Planned: "planned",
  "In progress": "in_progress",
  Review: "review",
  Done: "done",
};
const dateLabel = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });

/** Keep the dashboard's interactive cards visually consistent in both themes. */
function DashboardCard({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      {...props}
      className={cn(
        "group w-full cursor-pointer space-y-2 rounded-lg border bg-card p-4 text-left transition-colors duration-150 hover:border-ring/50 hover:bg-accent focus-visible:border-ring focus-visible:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none",
        className,
      )}
    />
  );
}

/** Dashboard presentation follows the product; all inputs remain fictional local data. */
export default function DemoHome({
  navigate,
}: {
  navigate: (value: Destination) => void;
}) {
  const { data } = useDemo();
  const [historyOpen, setHistoryOpen] = useState(false);
  const completed = data.tickets.filter(
    (ticket) => ticket.assignee === "maya" && ticket.status === "Done",
  );
  const mine = data.tickets.filter(
    (ticket) => ticket.assignee === "maya" && ticket.status !== "Done",
  );
  const urgent = mine.filter(
    (ticket) => ticket.priority.toLowerCase() === "urgent",
  );
  const stats = [
    {
      label: "My open tickets",
      value: mine.length,
      detail: "Assigned to you",
      view: "tickets",
    },
    {
      label: "In progress",
      value: data.tickets.filter((ticket) => ticket.status === "In progress")
        .length,
      detail: "Across your Teams",
      view: "board",
    },
    {
      label: "Awaiting review",
      value: data.tickets.filter((ticket) => ticket.status === "Review").length,
      detail: "Across your Teams",
      view: "tickets",
    },
    {
      label: "Active sprints",
      value: data.sprints.length,
      detail: "Across your Teams",
      view: "sprints",
    },
  ];
  const openTicket = (selected: string) =>
    navigate({ space: "sprints", view: "tickets", selected });
  return (
    <div className="space-y-6 p-4 pb-28 sm:p-6 sm:pb-28">
      <header className="space-y-1">
        <h1 className="type-page-title">
          Hello, {data.people[0].name.split(" ")[0]}
        </h1>
        <p className="type-body text-muted-foreground">
          Your priorities and what’s coming up, across your Teams.
        </p>
      </header>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {stats.map((stat) => (
          <DashboardCard
            key={stat.label}
            onClick={() => navigate({ space: "sprints", view: stat.view })}
          >
            <p className="type-caption text-muted-foreground">{stat.label}</p>
            <p className="type-display tabular-nums">{stat.value}</p>
            <p className="type-caption text-muted-foreground">{stat.detail}</p>
          </DashboardCard>
        ))}
      </div>
      <DashboardCard onClick={() => setHistoryOpen(true)}>
        <span className="type-title block">Completed work</span>
        <span className="type-display block">{completed.length}</span>
        <span className="type-caption text-muted-foreground">
          View your work history
        </span>
      </DashboardCard>
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-h-[85svh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Completed work</DialogTitle>
            <DialogDescription>
              Completed tickets in this fictional workspace. This demo does not
              collect historical completion dates or points.
            </DialogDescription>
          </DialogHeader>
          {completed.length ? (
            completed.map((ticket) => (
              <button
                key={ticket.id}
                className="rounded-lg p-3 text-left hover:bg-accent/30"
                onClick={() => {
                  setHistoryOpen(false);
                  openTicket(ticket.id);
                }}
              >
                <span className="type-label block">
                  {ticket.key} · {ticket.title}
                </span>
                <span className="type-caption text-muted-foreground">
                  {data.sprints.find((sprint) => sprint.id === ticket.sprint)
                    ?.name ?? "No sprint"}
                </span>
              </button>
            ))
          ) : (
            <p className="type-body text-muted-foreground">
              Your next completed ticket will appear here.
            </p>
          )}
        </DialogContent>
      </Dialog>
      <div className="grid min-w-0 gap-4 xl:grid-cols-3">
        <div className="min-w-0 space-y-4 xl:col-span-2">
          <section className="space-y-3 rounded-lg border p-4">
            <h2 className="type-title">Needs attention</h2>
            {urgent.length ? (
              urgent.map((ticket) => (
                <button
                  key={ticket.id}
                  className="demo-nav-link"
                  onClick={() => openTicket(ticket.id)}
                >
                  {ticket.title}
                </button>
              ))
            ) : (
              <p className="type-body flex items-center gap-2 text-muted-foreground">
                <CheckCircle2 className="size-4 shrink-0" />
                No overdue milestones or urgent tickets assigned to you.
              </p>
            )}
          </section>
          <section className="space-y-4 rounded-lg border p-4">
            <h2 className="type-title">Active sprints</h2>
            {data.sprints.map((sprint) => {
              const tickets = data.tickets.filter(
                (ticket) => ticket.sprint === sprint.id,
              );
              const done = tickets.filter(
                (ticket) => ticket.status === "Done",
              ).length;
              const progress = tickets.length
                ? Math.round((done / tickets.length) * 100)
                : 0;
              return (
                <button
                  key={sprint.id}
                  className="block w-full space-y-2 rounded-md p-2 text-left hover:bg-accent/30"
                  onClick={() => navigate({ space: "sprints", view: "board" })}
                >
                  <div className="flex justify-between gap-3">
                    <span>
                      <span className="type-label block">{sprint.name}</span>
                      <span className="type-caption text-muted-foreground">
                        Launch crew · Ends {dateLabel(sprint.end)}
                      </span>
                    </span>
                    <span className="type-caption shrink-0 text-muted-foreground">
                      {done}/{tickets.length} done
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`${sprint.name} ticket completion`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progress}
                    className="h-1.5 overflow-hidden rounded-full bg-muted"
                  >
                    <div
                      className="h-full rounded-full bg-foreground"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </section>
          <section className="space-y-3 rounded-lg border p-4">
            <header className="flex items-center justify-between">
              <h2 className="type-title">My tickets</h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate({ space: "sprints", view: "tickets" })}
              >
                View tickets
              </Button>
            </header>
            <ul className="divide-y">
              {mine.map((ticket) => (
                <li key={ticket.id}>
                  <button
                    className="flex w-full flex-wrap items-center gap-3 rounded-md px-3 py-3 text-left hover:bg-accent/30"
                    onClick={() => openTicket(ticket.id)}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="type-label block truncate">
                        {ticket.title}
                      </span>
                      <span className="type-caption text-muted-foreground">
                        {ticket.key} · Launch crew ·{" "}
                        {ticket.priority.toLowerCase()} priority
                      </span>
                    </span>
                    <TicketStatusBadge status={statusMap[ticket.status]} />
                    <ArrowUpRight className="size-3 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
            {!mine.length && (
              <p className="type-body text-muted-foreground">
                No open tickets assigned to you.
              </p>
            )}
          </section>
        </div>
        <div className="min-w-0 space-y-4">
          <section className="space-y-3 rounded-lg border p-4">
            <header className="flex items-center justify-between">
              <h2 className="type-section-title">Coming up</h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate({ space: "calendar", view: "all" })}
              >
                Calendar
              </Button>
            </header>
            <p className="type-caption text-muted-foreground">
              Live calls and the next 7 days
            </p>
            {data.events.map((event) => (
              <button
                key={event.id}
                className="flex w-full items-center gap-3 rounded-md p-2 text-left hover:bg-accent/50"
                onClick={() => navigate({ space: "calls", view: "all" })}
              >
                <Phone className="size-4 shrink-0 text-muted-foreground" />
                <span>
                  <span className="type-label block">{event.title}</span>
                  <span className="type-caption text-muted-foreground">
                    {dateLabel(event.date)} · {event.time}
                  </span>
                </span>
              </button>
            ))}
          </section>
          <section className="space-y-3 rounded-lg border p-4">
            <h2 className="type-section-title">Deadlines</h2>
            <p className="type-caption text-muted-foreground">
              Sprint ends and target releases
            </p>
            {[
              ...data.sprints.map((item) => ({
                ...item,
                kind: "sprints",
                detail: "Sprint ends",
              })),
              ...data.versions.map((item) => ({
                ...item,
                kind: "versions",
                detail: "Target release",
              })),
            ].map((item) => (
              <button
                key={`${item.kind}-${item.id}`}
                className="flex w-full items-start gap-3 rounded-md p-2 text-left hover:bg-accent/50"
                onClick={() => navigate({ space: "sprints", view: item.kind })}
              >
                <Flag className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="type-label block">{item.name}</span>
                  <span className="type-caption text-muted-foreground">
                    Launch crew · {item.detail}
                  </span>
                </span>
                <span className="type-caption shrink-0 text-muted-foreground">
                  {dateLabel(item.end)}
                </span>
              </button>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
}
