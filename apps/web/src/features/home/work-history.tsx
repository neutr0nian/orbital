import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { jsonRequest } from "@/lib/http";
import { groupWorkHistory } from "@/lib/work-history";
import type { WorkHistorySnapshot } from "@teamspace/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

export function WorkHistory() {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState<"week" | "sprint">("week");
  const query = useQuery({
    queryKey: ["home", "work-history"],
    queryFn: () => jsonRequest<WorkHistorySnapshot>("/home/work-history"),
    refetchInterval: 30000,
  });
  const items = query.data?.items ?? [];
  const groups = groupWorkHistory(items, group);
  const max = Math.max(1, ...groups.map((value) => value.tickets));
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="w-full space-y-2 rounded-lg border bg-card p-4 text-left transition-colors hover:bg-accent/30 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className="type-title block">Completed work</span>
        <span className="type-display block">
          {query.isPending ? "…" : items.length}
        </span>
        <span className="type-caption text-muted-foreground">
          {query.error
            ? "Unable to load history · open to retry"
            : `${items.reduce((sum, item) => sum + (item.points ?? 0), 0)} points · View your work history`}
        </span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85svh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Completed work</DialogTitle>
            <DialogDescription>
              Tickets credited to you at completion. Each ticket is counted
              once, using its latest completion. Tracking starts with this
              release; older completions are not backdated.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Button
              variant={group === "week" ? "secondary" : "ghost"}
              onClick={() => setGroup("week")}
            >
              By week
            </Button>
            <Button
              variant={group === "sprint" ? "secondary" : "ghost"}
              onClick={() => setGroup("sprint")}
            >
              By sprint
            </Button>
          </div>
          {query.error && (
            <Button variant="outline" onClick={() => void query.refetch()}>
              Retry loading history
            </Button>
          )}
          {!query.isPending && !query.error && !items.length && (
            <p className="type-body text-muted-foreground">
              Your next completed ticket will appear here.
            </p>
          )}
          {groups.map(({ id, label, ...total }) => (
            <div key={id} className="space-y-2">
              <div className="flex justify-between gap-3 type-caption">
                <span>{label}</span>
                <span>
                  {total.tickets} tickets · {total.points} points
                </span>
              </div>
              <div className="h-2 rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${(total.tickets / max) * 100}%` }}
                />
              </div>
            </div>
          ))}
          <ul className="space-y-1">
            {[...items]
              .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
              .map((item) => (
                <li key={item.ticketId}>
                  <Link
                    to="/sprints/teams/$teamId/tickets/$ticketId"
                    params={{ teamId: item.teamId, ticketId: item.ticketId }}
                    className="block rounded-lg p-3 hover:bg-accent/30"
                  >
                    <span className="type-label">
                      ORB-{item.number} · {item.title}
                    </span>
                    <span className="type-caption block text-muted-foreground">
                      {new Date(item.completedAt).toLocaleDateString()} ·{" "}
                      {item.points ?? 0} points
                    </span>
                  </Link>
                </li>
              ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
