import { OrbitalLoader } from "@/components/loading";
import { OrbIcon } from "@/components/orb-icon";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { authClient } from "@/lib/auth";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { AssistantAction, AssistantTurn } from "@teamspace/shared";
import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { assistantApi } from "./api";
import { AssistantActivity } from "./assistant-activity";

function ActionCard({
  turn,
  action,
}: {
  turn: AssistantTurn;
  action: AssistantAction;
}) {
  const cache = useQueryClient(),
    { data: session } = authClient.useSession();
  const [edits, setEdits] = useState<Record<string, unknown>>({});
  useEffect(() => setEdits({}), [action.id, action.status]);
  const approve = useMutation({
    mutationFn: (accepted: boolean) =>
      assistantApi<AssistantTurn>(
        `/turns/${turn.id}/actions/${action.id}`,
        "POST",
        { approve: accepted, edits: accepted ? edits : undefined },
      ),
    onSuccess: async () => {
      await Promise.all(
        [
          "assistant",
          "chat",
          "sprints",
          "pages",
          "calls",
          "home",
          "personal-widgets",
          "notifications",
        ].map((key) => cache.invalidateQueries({ queryKey: [key] })),
      );
    },
  });
  const mine = session?.user.id === turn.userId,
    pending = action.status === "pending";
  const contentField = ["description", "body", "text"].find(
    (k) =>
      typeof action.args[k] === "string" &&
      String(action.args[k]).trim().length > 0,
  );
  const titleField = ["title", "name"].find(
    (k) => typeof action.args[k] === "string",
  );
  const result =
    action.result && typeof action.result === "object"
      ? (action.result as Record<string, unknown>)
      : null;
  const scalarFields = [
    "priority",
    "status",
    "points",
    "startDate",
    "releaseDate",
    "startsAt",
    "durationMinutes",
    "durationDays",
    "date",
    "kind",
  ];
  return (
    <div
      className="space-y-3 rounded-lg border bg-card p-3"
      onClick={(e) => e.stopPropagation()}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="type-label">{action.label}</h3>
        <span className="type-caption text-muted-foreground">
          {action.status === "pending"
            ? "Needs your approval"
            : action.status === "uncertain"
              ? "Check the result"
              : action.status}
        </span>
      </header>
      {action.preview?.map((row, i) => (
        <p key={i} className="type-caption text-muted-foreground">
          {row.label}: {row.value}
        </p>
      ))}
      {titleField &&
        (pending && mine ? (
          <Input
            aria-label="Proposed title"
            className="font-normal"
            value={String(edits[titleField] ?? action.args[titleField])}
            onChange={(e) =>
              setEdits((v) => ({ ...v, [titleField]: e.target.value }))
            }
          />
        ) : (
          <p className="type-body">{String(action.args[titleField])}</p>
        ))}
      {contentField &&
        (pending && mine ? (
          <Textarea
            aria-label="Proposed content"
            className="field-sizing-fixed max-h-64 font-normal"
            rows={4}
            value={String(edits[contentField] ?? action.args[contentField])}
            onChange={(e) =>
              setEdits((v) => ({ ...v, [contentField]: e.target.value }))
            }
          />
        ) : (
          <p className="type-body whitespace-pre-wrap">
            {String(action.args[contentField])}
          </p>
        ))}
      {Array.isArray(action.args.tickets) && (
        <div className="space-y-3">
          {action.args.tickets.map((item, index) => {
            const ticket = item as Record<string, unknown>;
            return (
              <details key={index} className="rounded-md border p-2">
                <summary className="type-label cursor-pointer">
                  {String(ticket.title ?? `Ticket ${index + 1}`)}
                </summary>
                <p className="type-body mt-2 whitespace-pre-wrap">
                  {String(ticket.description ?? "")}
                </p>
              </details>
            );
          })}
        </div>
      )}
      <p className="type-caption text-muted-foreground">
        On behalf of {turn.userName ?? "the requester"} · Your permissions apply
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {scalarFields
          .filter((k) => action.args[k] != null)
          .map((k) => (
            <span key={k} className="type-caption text-muted-foreground">
              {(
                {
                  startsAt: "Starts",
                  durationMinutes: "Minutes",
                  durationDays: "Days",
                  startDate: "Start date",
                  releaseDate: "Release date",
                } as Record<string, string>
              )[k] ?? k}
              : {String(action.args[k]).replaceAll("_", " ")}
            </span>
          ))}
      </div>
      {result?.error != null && (
        <p role="alert" className="type-body text-destructive">
          {String(result.error)} Check the destination before trying again.
        </p>
      )}
      {action.status === "completed" && (
        <p className="type-caption flex items-center gap-1 text-muted-foreground">
          <Check className="size-3" />
          Change completed.
        </p>
      )}
      {action.status === "completed" &&
        typeof result?.id === "string" &&
        action.tool === "create_ticket" && (
          <Link
            to="/sprints/tickets"
            search={{
              team: String(action.args.teamId),
              q: `ORB-${result.number}`,
            }}
            className="type-caption underline"
          >
            Open ticket
          </Link>
        )}
      {action.status === "completed" &&
        typeof result?.id === "string" &&
        ["create_page", "append_page_text", "rename_page"].includes(
          action.tool,
        ) && (
          <Link
            to="/pages/$pageId"
            params={{ pageId: result.id }}
            className="type-caption underline"
          >
            Open Page
          </Link>
        )}
      {pending &&
        (mine ? (
          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              variant="ghost"
              disabled={approve.isPending}
              onClick={() => approve.mutate(false)}
            >
              Decline
            </Button>
            <Button
              size="sm"
              disabled={approve.isPending}
              onClick={() => approve.mutate(true)}
            >
              {approve.isPending && <OrbitalLoader className="size-3" />}Approve
            </Button>
          </div>
        ) : (
          <p className="type-caption text-muted-foreground">
            Waiting for the requester to approve.
          </p>
        ))}
      {approve.error && (
        <p role="alert" className="type-caption text-destructive">
          {approve.error.message}
        </p>
      )}
    </div>
  );
}
export function AssistantTurnContent({
  turn,
  shared = false,
}: {
  turn: AssistantTurn;
  shared?: boolean;
}) {
  const cache = useQueryClient(),
    { data: session } = authClient.useSession();
  const cancel = useMutation({
    mutationFn: () => assistantApi(`/turns/${turn.id}/cancel`, "POST", {}),
    onSuccess: () => cache.invalidateQueries({ queryKey: ["assistant"] }),
  });
  return (
    <div className="min-w-0 space-y-3">
      <AssistantActivity turn={turn} shared={shared} />
      <AssistantAudit turn={turn} />
      {turn.answer && (
        <p className="type-body whitespace-pre-wrap break-words">
          {turn.answer}
        </p>
      )}
      {turn.actions.map((action) => (
        <ActionCard key={action.id} action={action} turn={turn} />
      ))}
      {turn.status === "running" && session?.user.id === turn.userId && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => cancel.mutate()}
          disabled={cancel.isPending}
        >
          Stop
        </Button>
      )}
      {cancel.error && (
        <p role="alert" className="type-caption text-destructive">
          {cancel.error.message}
        </p>
      )}
    </div>
  );
}
export function SharedAssistantTurn({ id }: { id: string }) {
  const q = useQuery({
    queryKey: ["assistant", "turn", id],
    queryFn: () => assistantApi<AssistantTurn>(`/turns/${id}`),
    refetchInterval: (q) =>
      q.state.data?.status === "running"
        ? 1000
        : q.state.data?.status === "awaiting_approval"
          ? 5000
          : 30000,
  });
  return q.data ? (
    <AssistantTurnContent turn={q.data} shared />
  ) : q.isError ? (
    <p className="type-caption text-muted-foreground">
      Assistant details are unavailable.
    </p>
  ) : (
    <p className="type-caption flex items-center gap-2 text-muted-foreground">
      <OrbIcon className="size-3" />
      Orb is working…
    </p>
  );
}

function AssistantAudit({ turn }: { turn: AssistantTurn }) {
  const { data: session } = authClient.useSession(),
    [open, setOpen] = useState(false);
  const events = useQuery({
    queryKey: ["assistant", "audit", turn.id, session?.user.id],
    enabled:
      open && session?.user.id === turn.userId && !turn.contextUnavailable,
    queryFn: () =>
      assistantApi<
        {
          id: string;
          event: string;
          executor: string;
          createdAt: string;
          details: { tool?: string };
        }[]
      >(`/turns/${turn.id}/audit`),
    refetchInterval: open && turn.status === "running" ? 5000 : false,
  });
  if (session?.user.id !== turn.userId || turn.contextUnavailable) return null;
  const labels: Record<string, string> = {
    "request.started": "Request received",
    "scope.checked": "Scope checked",
    "tool.read": "Read permitted context",
    "tool.denied": "Read blocked",
    "action.proposed": "Change proposed",
    "action.denied": "Change blocked",
    "action.approved": "You approved the change",
    "action.declined": "You declined the change",
    "action.blocked": "Current access or policy blocked approval",
    "action.completed": "Change completed via Orb",
    "action.failed": "Change could not be completed",
    "request.failed": "Request stopped safely",
  };
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="type-caption cursor-pointer text-muted-foreground hover:text-foreground">
        {open ? "Hide" : "View"} audit trail
      </CollapsibleTrigger>
      <CollapsibleContent>
        <p className="type-caption py-2 text-muted-foreground">
          On behalf of {turn.userName ?? session?.user.name}. Your permissions
          apply.
        </p>
        {events.isPending ? (
          <p className="type-caption" role="status">
            Loading audit trail…
          </p>
        ) : events.error ? (
          <p role="alert" className="type-caption text-destructive">
            {events.error.message}
          </p>
        ) : (
          <ol className="space-y-2">
            {events.data?.map((event) => (
              <li
                key={event.id}
                className="type-caption flex flex-wrap justify-between gap-2"
              >
                <span>
                  {labels[event.event] ?? "Policy decision"}
                  {event.details.tool
                    ? ` · ${event.details.tool.replaceAll("_", " ")}`
                    : ""}
                </span>
                <time
                  className="text-muted-foreground"
                  dateTime={event.createdAt}
                >
                  {new Date(event.createdAt).toLocaleTimeString(undefined, {
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </time>
              </li>
            ))}
          </ol>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
