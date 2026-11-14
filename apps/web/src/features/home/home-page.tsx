import { LoadingSkeleton } from "@/components/loading";
import { WorkHistory } from "./work-history";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TicketStatusBadge } from "@/features/sprints/ticket-status-badge";
import { authClient } from "@/lib/auth";
import { jsonRequest } from "@/lib/http";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { HomeDeadline, HomeSnapshot } from "@teamspace/shared";
import {
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  Flag,
  Phone,
} from "lucide-react";
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dateLabel = (s: string) =>
  new Date(`${s}T12:00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
function DeadlineLink({ item, day }: { item: HomeDeadline; day: string }) {
  return (
    <Link
      to={item.kind === "sprint" ? "/sprints" : "/sprints/versions"}
      search={{ team: item.teamId }}
      className="flex items-start gap-3 rounded-md p-2 hover:bg-accent/50"
    >
      <Flag className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="type-label block truncate">
          {item.kind === "sprint" ? item.name : `Release ${item.name}`}
        </span>
        <span className="type-caption block text-muted-foreground">
          {item.teamName} ·{" "}
          {item.kind === "sprint" ? "Sprint ends" : "Target release"}
        </span>
      </span>
      <span className="type-caption shrink-0 text-muted-foreground">
        {item.date < day ? "Overdue · " : item.date === day ? "Today · " : ""}
        {dateLabel(item.date)}
      </span>
    </Link>
  );
}
export default function HomePage() {
  const day = dayKey(new Date());
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { data: session } = authClient.useSession();
  const query = useQuery({
    queryKey: ["home", day, timezone],
    queryFn: ({ signal }) =>
      jsonRequest<HomeSnapshot>(
        `/home?${new URLSearchParams({ day, timezone })}`,
        "GET",
        undefined,
        signal,
      ),
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
    retry: 1,
  });
  const data = query.data;
  const overdue = data?.deadlines.filter((d) => d.date < day) ?? [];
  const urgent = data?.myTickets.filter((t) => t.priority === "urgent") ?? [];
  return (
    <div className="space-y-6 p-4 pb-28 sm:p-6 sm:pb-28">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="type-page-title">
            {session?.user.name
              ? `Hello, ${session.user.name.split(" ")[0]}`
              : "Home"}
          </h1>
          <p className="type-body text-muted-foreground">
            Your priorities and what’s coming up, across your Teams.
          </p>
        </div>
      </header>
      {query.isPending ? (
        <LoadingSkeleton variant="board" label="Loading your dashboard" />
      ) : query.isError ? (
        <div role="alert" className="space-y-3 rounded-lg border p-4">
          <p className="type-body">{query.error.message}</p>
          <Button variant="outline" onClick={() => void query.refetch()}>
            Retry
          </Button>
        </div>
      ) : (
        data && (
          <>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              {[
                {
                  label: "My open tickets",
                  value: data.stats.myOpen,
                  detail: "Assigned to you",
                  to: "/sprints/tickets" as const,
                },
                {
                  label: "In progress",
                  value: data.stats.teamInProgress,
                  detail: "Across your Teams",
                  to: "/sprints/board" as const,
                },
                {
                  label: "Awaiting review",
                  value: data.stats.teamReview,
                  detail: "Across your Teams",
                  to: "/sprints/tickets" as const,
                },
                {
                  label: "Active sprints",
                  value: data.stats.activeSprints,
                  detail: "Across your Teams",
                  to: "/sprints" as const,
                },
              ].map((item) => (
                <Link
                  key={item.label}
                  to={item.to}
                  className="space-y-2 rounded-lg border bg-card p-4 transition-colors hover:bg-accent/30 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <p className="type-caption text-muted-foreground">
                    {item.label}
                  </p>
                  <p className="type-display tabular-nums">{item.value}</p>
                  <p className="type-caption text-muted-foreground">
                    {item.detail}
                  </p>
                </Link>
              ))}
            </div>
            <WorkHistory />
            <div className="grid min-w-0 gap-4 xl:grid-cols-3">
              <div className="min-w-0 space-y-4 xl:col-span-2">
                <section
                  aria-label="Needs attention"
                  className="space-y-3 rounded-lg border p-4"
                >
                  <h2 className="type-title">Needs attention</h2>
                  {!overdue.length && !urgent.length ? (
                    <p className="type-body flex items-center gap-2 text-muted-foreground">
                      <CheckCircle2 className="size-4" />
                      No overdue milestones or urgent tickets assigned to you.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {overdue.slice(0, 3).map((d) => (
                        <DeadlineLink
                          key={`${d.kind}:${d.id}`}
                          item={d}
                          day={day}
                        />
                      ))}
                      {urgent.slice(0, 3).map((t) => (
                        <Link
                          key={t.id}
                          to="/sprints/tickets"
                          search={{ team: t.teamId, q: `ORB-${t.number}` }}
                          className="flex items-center justify-between gap-3 rounded-md p-2 hover:bg-accent/50"
                        >
                          <span className="min-w-0">
                            <span className="type-label block truncate">
                              {t.title}
                            </span>
                            <span className="type-caption text-muted-foreground">
                              ORB-{t.number} · {t.teamName}
                            </span>
                          </span>
                          <Badge variant="outline">Urgent</Badge>
                        </Link>
                      ))}
                    </div>
                  )}
                </section>
                <section
                  aria-label="Active sprints"
                  className="space-y-4 rounded-lg border p-4"
                >
                  <h2 className="type-title">Active sprints</h2>
                  {!data.sprints.length ? (
                    <p className="type-body text-muted-foreground">
                      No active sprints in your Teams.
                    </p>
                  ) : (
                    data.sprints.map((s) => {
                      const progress = s.total
                        ? Math.round((s.done / s.total) * 100)
                        : 0;
                      return (
                        <Link
                          key={s.id}
                          to="/sprints/board"
                          search={{ team: s.teamId, sprint: s.id }}
                          className="block space-y-2 rounded-md p-2 hover:bg-accent/30"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <span className="min-w-0">
                              <span className="type-label block truncate">
                                {s.name}
                              </span>
                              <span className="type-caption text-muted-foreground">
                                {s.teamName} · Ends {dateLabel(s.endDate)}
                              </span>
                            </span>
                            <span className="type-caption shrink-0 text-muted-foreground">
                              {s.done}/{s.total} done
                            </span>
                          </div>
                          <div
                            role="progressbar"
                            aria-label={`${s.name} ticket completion`}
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
                          <p className="type-caption text-muted-foreground">
                            {s.donePoints}/{s.points} estimated points complete
                          </p>
                        </Link>
                      );
                    })
                  )}
                </section>
                <section
                  aria-label="My tickets"
                  className="space-y-3 rounded-lg border p-4"
                >
                  <header className="flex items-center justify-between">
                    <h2 className="type-title">My tickets</h2>
                    <Link
                      to="/sprints/tickets"
                      search={{ team: data.myTickets[0]?.teamId }}
                      className="type-caption text-muted-foreground hover:underline"
                    >
                      View tickets
                    </Link>
                  </header>
                  {!data.myTickets.length ? (
                    <p className="type-body text-muted-foreground">
                      No open tickets assigned to you.
                    </p>
                  ) : (
                    <ul className="divide-y">
                      {data.myTickets.map((t) => (
                        <li key={t.id}>
                          <Link
                            to="/sprints/tickets"
                            search={{ team: t.teamId, q: `ORB-${t.number}` }}
                            className="flex flex-wrap items-center gap-3 rounded-md px-3 py-3 hover:bg-accent/30"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="type-label block truncate">
                                {t.title}
                              </span>
                              <span className="type-caption text-muted-foreground">
                                ORB-{t.number} · {t.teamName} · {t.priority}{" "}
                                priority
                              </span>
                            </span>
                            <TicketStatusBadge status={t.status} />
                            <ArrowUpRight className="size-3 shrink-0 text-muted-foreground" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
              <div className="min-w-0 space-y-4">
                <section className="space-y-3 rounded-lg border p-4">
                  <div className="flex items-center justify-between">
                    <h2 className="type-section-title">Coming up</h2>
                    <Link
                      to="/calendar"
                      className="type-caption text-muted-foreground hover:underline"
                    >
                      Calendar
                    </Link>
                  </div>
                  <p className="type-caption text-muted-foreground">
                    Live calls and the next 7 days
                  </p>
                  {!data.agenda.length ? (
                    <p className="type-body text-muted-foreground">
                      No upcoming calls or personal events.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {data.agenda.map((item) => (
                        <Link
                          key={item.id}
                          to={item.kind === "call" ? "/calls" : "/calendar"}
                          search={item.kind === "call" ? { call: item.id } : {}}
                          className="flex items-start gap-3 rounded-md p-2 hover:bg-accent/30"
                        >
                          {item.kind === "call" ? (
                            <Phone className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                          ) : (
                            <CalendarDays className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                          )}
                          <span className="min-w-0">
                            <span className="type-label block truncate">
                              {item.title}
                            </span>
                            <span className="type-caption text-muted-foreground">
                              {item.startsAt
                                ? new Date(item.startsAt).toLocaleString(
                                    undefined,
                                    { dateStyle: "medium", timeStyle: "short" },
                                  )
                                : item.date
                                  ? dateLabel(item.date)
                                  : "Live now"}
                            </span>
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </section>
                <section className="space-y-3 rounded-lg border p-4">
                  <h2 className="type-section-title">Deadlines</h2>
                  <p className="type-caption text-muted-foreground">
                    Sprint ends and target releases · next 14 days
                  </p>
                  {!data.deadlines.length ? (
                    <p className="type-body text-muted-foreground">
                      No deadlines coming up.
                    </p>
                  ) : (
                    data.deadlines.map((item) => (
                      <DeadlineLink
                        key={`${item.kind}:${item.id}`}
                        item={item}
                        day={day}
                      />
                    ))
                  )}
                </section>
              </div>
            </div>
          </>
        )
      )}
    </div>
  );
}
