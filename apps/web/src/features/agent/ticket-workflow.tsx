import { LoadingSkeleton, OrbitalLoader } from "@/components/loading";
import { OrbIcon } from "@/components/orb-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OptionPicker } from "@/components/ui/option-picker";
import { Textarea } from "@/components/ui/textarea";
import { jsonRequest } from "@/lib/http";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearch } from "@tanstack/react-router";
import type {
  AgentOptions,
  AgentRun,
  AgentTicketDraft,
} from "@teamspace/shared";
import { ArrowUpRight, Check, X } from "lucide-react";
import { useEffect, useState } from "react";
function api<T>(path = "", method = "GET", body?: unknown): Promise<T> {
  return jsonRequest<T>(`/agent${path}`, method, body);
}
const statusLabel = {
  running: "Working",
  awaiting_approval: "Review draft",
  completed: "Completed",
  cancelled: "Cancelled",
  failed: "Needs attention",
};
export default function AgentPage() {
  const cache = useQueryClient();
  const search = useSearch({ strict: false });
  const [pageId, setPageId] = useState(search.sourcePage ?? ""),
    [teamId, setTeamId] = useState(""),
    [sprintId, setSprintId] = useState("");
  const [provider, setProvider] = useState("demo"),
    [count, setCount] = useState(3),
    [prompt, setPrompt] = useState(
      "Break this Page into actionable tickets with acceptance criteria for the selected sprint.",
    );
  const [selected, setSelected] = useState<string | null>(null),
    [draft, setDraft] = useState<AgentTicketDraft[]>([]);
  const options = useQuery({
    queryKey: ["agent", "options"],
    queryFn: () => api<AgentOptions>("/options"),
    refetchOnWindowFocus: true,
  });
  const history = useQuery({
    queryKey: ["agent", "runs"],
    queryFn: () => api<AgentRun[]>("/runs"),
    refetchInterval: (q) =>
      q.state.data?.some((r) => r.status === "running") ? 1000 : 10000,
  });
  const runs = history.data ?? [];
  const run = runs.find((r) => r.id === selected);
  useEffect(() => {
    if (!selected && runs[0]) setSelected(runs[0].id);
  }, [runs, selected]);
  useEffect(() => {
    setDraft(run?.draft ?? []);
  }, [run?.id, run?.revision]);
  useEffect(() => {
    if (search.sourcePage) setPageId(search.sourcePage);
  }, [search.sourcePage]);
  const create = useMutation({
    mutationFn: () =>
      api<AgentRun>("/runs", "POST", {
        requestId: crypto.randomUUID(),
        pageId,
        teamId,
        sprintId,
        count,
        prompt,
        provider,
      }),
    onSuccess: async (r) => {
      setSelected(r.id);
      await cache.invalidateQueries({ queryKey: ["agent", "runs"] });
    },
  });
  const approve = useMutation({
    mutationFn: () =>
      api<AgentRun>(`/runs/${run!.id}/approve`, "POST", {
        revision: run!.revision,
        tickets: draft,
      }),
    onSuccess: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["agent"] }),
        cache.invalidateQueries({ queryKey: ["sprints"] }),
        cache.invalidateQueries({ queryKey: ["home"] }),
      ]);
    },
  });
  const cancel = useMutation({
    mutationFn: () => api(`/runs/${run!.id}/cancel`, "POST", {}),
    onSuccess: () => cache.invalidateQueries({ queryKey: ["agent"] }),
  });
  const target = options.data?.teams.find((t) => t.id === teamId);
  const working = runs.some((r) => r.status === "running");
  const editable =
    run?.status === "awaiting_approval" &&
    !approve.isPending &&
    !cancel.isPending;
  const update = (index: number, changes: Partial<AgentTicketDraft>) =>
    setDraft((items) =>
      items.map((t, i) => (i === index ? { ...t, ...changes } : t)),
    );
  const error = create.error ?? approve.error ?? cancel.error;
  if (options.isPending)
    return <LoadingSkeleton variant="chat" label="Loading Orb" />;
  if (options.isError)
    return (
      <div role="alert" className="space-y-3 p-6">
        <p>Unable to load assistant context.</p>
        <Button variant="outline" onClick={() => void options.refetch()}>
          Retry
        </Button>
      </div>
    );
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 pb-24 sm:p-6">
      <header className="space-y-2">
        <h1 className="type-page-title flex items-center gap-2">
          <OrbIcon className="size-5" />
          Orb
        </h1>
        <p className="type-body text-muted-foreground">
          Turn a feature brief into tickets. Review every change before it
          reaches your Team.
        </p>
      </header>
      <form
        className="space-y-4 rounded-lg border p-4"
        onSubmit={(e) => {
          e.preventDefault();
          approve.reset();
          cancel.reset();
          create.mutate();
        }}
      >
        <div className="grid min-w-0 gap-3 sm:grid-cols-3">
          <label className="type-label min-w-0 space-y-2">
            <span>Source Page</span>
            <OptionPicker
              label="Source Page"
              value={pageId}
              onChange={setPageId}
              options={options.data.pages.map((p) => ({
                value: p.id,
                label: p.title,
              }))}
              disabled={create.isPending || working}
            />
          </label>
          <label className="type-label min-w-0 space-y-2">
            <span>Team</span>
            <OptionPicker
              label="Target Team"
              value={teamId}
              onChange={(value) => {
                setTeamId(value);
                setSprintId("");
              }}
              options={options.data.teams.map((t) => ({
                value: t.id,
                label: t.name,
              }))}
              disabled={create.isPending || working}
            />
          </label>
          <label className="type-label min-w-0 space-y-2">
            <span>Sprint</span>
            <OptionPicker
              label="Target sprint"
              value={sprintId}
              onChange={setSprintId}
              options={(target?.sprints ?? []).map((s) => ({
                value: s.id,
                label: s.name,
              }))}
              disabled={!target || create.isPending || working}
            />
          </label>
        </div>
        {!options.data.pages.length && (
          <p className="type-body text-muted-foreground">
            Create a Page with your feature brief to get started.{" "}
            <Link to="/pages" className="underline">
              Open Pages
            </Link>
          </p>
        )}
        {target && !target.sprints.length && (
          <p className="type-caption text-muted-foreground">
            This Team needs a planned or active sprint. A Team admin can create
            one in Sprints.
          </p>
        )}
        <label className="type-label block space-y-2">
          <span>What should Orb do?</span>
          <Textarea
            className="field-sizing-fixed max-h-64 overflow-y-auto font-normal"
            required
            rows={2}
            minLength={5}
            maxLength={2000}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={working || create.isPending}
          />
        </label>
        <div className="flex flex-wrap items-end gap-3">
          <label className="type-caption min-w-48 space-y-2">
            <span>Mode</span>
            <OptionPicker
              label="Assistant mode"
              value={provider}
              onChange={setProvider}
              options={[
                { value: "demo", label: "Demo · no model" },
                ...(options.data.openaiConfigured
                  ? [
                      {
                        value: "openai",
                        label: `OpenAI · ${options.data.model}`,
                      },
                    ]
                  : []),
              ]}
              disabled={working || create.isPending}
            />
          </label>
          <label className="type-caption w-20 space-y-2">
            <span>Tickets</span>
            <Input
              className="font-normal"
              aria-label="Number of tickets"
              type="number"
              min={1}
              max={8}
              required
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              disabled={working || create.isPending}
            />
          </label>
          <Button
            className="sm:ml-auto"
            type="submit"
            disabled={
              !pageId ||
              !teamId ||
              !sprintId ||
              working ||
              create.isPending ||
              !Number.isInteger(count) ||
              count < 1 ||
              count > 8
            }
          >
            {create.isPending ? (
              <OrbitalLoader className="size-4" />
            ) : (
              <OrbIcon className="size-4" />
            )}
            Draft tickets
          </Button>
        </div>
        <p className="type-caption text-muted-foreground">
          {provider === "demo"
            ? "Demo mode uses a scripted example, not an LLM. You can still review and create real tickets after approval."
            : "The selected Page and your request will be sent to OpenAI. Only you can see this draft until you approve tickets for the selected Team."}
        </p>
        {!options.data.openaiConfigured && (
          <p className="type-caption text-muted-foreground">
            OpenAI isn’t connected yet. A server-side API key is required; a
            ChatGPT sign-in alone doesn’t connect the app.
          </p>
        )}
      </form>
      {error && (
        <p role="alert" className="type-body text-destructive">
          {error.message}
        </p>
      )}
      {history.isError && (
        <div role="alert" className="flex items-center gap-3 type-body">
          <span>Unable to load run history.</span>
          <Button variant="outline" onClick={() => void history.refetch()}>
            Retry
          </Button>
        </div>
      )}
      {!!runs.length && (
        <section className="space-y-3" aria-label="Recent assistant runs">
          <h2 className="type-label text-muted-foreground">Recent runs</h2>
          <div className="flex flex-wrap gap-2">
            {runs.slice(0, 8).map((r) => (
              <Button
                key={r.id}
                variant={r.id === selected ? "secondary" : "ghost"}
                size="sm"
                className="max-w-full"
                onClick={() => {
                  setSelected(r.id);
                  approve.reset();
                  cancel.reset();
                  create.reset();
                }}
              >
                <span className="truncate">{r.pageTitle}</span>
                <span className="type-caption text-muted-foreground">
                  {statusLabel[r.status]}
                </span>
              </Button>
            ))}
          </div>
        </section>
      )}
      {run && (
        <section
          aria-label="Assistant run"
          className="space-y-4 rounded-lg border p-4"
        >
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <h2 className="type-title">{statusLabel[run.status]}</h2>
              <p className="type-caption break-words text-muted-foreground">
                {run.pageTitle} → {run.teamName} · {run.sprintName}
              </p>
            </div>
            <Badge variant="outline">
              {run.provider === "demo" ? "Scripted demo" : run.model}
            </Badge>
          </header>
          <ol aria-label="Activity" className="space-y-2">
            {run.events.map((event, i) => (
              <li
                key={`${i}:${event.at}`}
                className="type-caption flex items-center gap-2 text-muted-foreground"
              >
                <Check className="size-3 shrink-0" />
                {event.label}
              </li>
            ))}
          </ol>
          {run.status === "running" && (
            <p role="status" className="type-body flex items-center gap-2">
              <OrbitalLoader className="size-4" />
              Preparing your draft…
            </p>
          )}
          {run.error && (
            <p role="alert" className="type-body text-destructive">
              {run.error}
            </p>
          )}
          {run.status === "awaiting_approval" && (
            <>
              <p className="type-body text-muted-foreground">
                Review and edit these tickets. Approving shares their content
                with all members of {run.teamName}. Estimates are suggestions;
                nothing has been created yet.
              </p>
              <div className="space-y-3">
                {draft.map((ticket, index) => (
                  <fieldset
                    disabled={!editable}
                    className="min-w-0 space-y-3 rounded-lg border p-3"
                    key={index}
                  >
                    <legend className="type-caption px-1 text-muted-foreground">
                      Ticket {index + 1}
                    </legend>
                    <label className="type-label block space-y-1">
                      <span>Title</span>
                      <Input
                        className="font-normal"
                        aria-label={`Ticket ${index + 1} title`}
                        value={ticket.title}
                        maxLength={200}
                        onChange={(e) =>
                          update(index, { title: e.target.value })
                        }
                      />
                    </label>
                    <label className="type-label block space-y-1">
                      <span>Description and acceptance criteria</span>
                      <Textarea
                        className="field-sizing-fixed max-h-64 overflow-y-auto font-normal"
                        aria-label={`Ticket ${index + 1} description`}
                        rows={5}
                        maxLength={10000}
                        value={ticket.description}
                        onChange={(e) =>
                          update(index, { description: e.target.value })
                        }
                      />
                    </label>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <label className="type-caption space-y-1">
                        <span>Type</span>
                        <OptionPicker
                          label={`Ticket ${index + 1} type`}
                          value={ticket.type}
                          onChange={(value) =>
                            update(index, {
                              type: value as AgentTicketDraft["type"],
                            })
                          }
                          options={["task", "story", "bug"].map((value) => ({
                            value,
                            label: value,
                          }))}
                          disabled={!editable}
                        />
                      </label>
                      <label className="type-caption space-y-1">
                        <span>Priority</span>
                        <OptionPicker
                          label={`Ticket ${index + 1} priority`}
                          value={ticket.priority}
                          onChange={(value) =>
                            update(index, {
                              priority: value as AgentTicketDraft["priority"],
                            })
                          }
                          options={["low", "medium", "high", "urgent"].map(
                            (value) => ({ value, label: value }),
                          )}
                          disabled={!editable}
                        />
                      </label>
                      <label className="type-caption space-y-1">
                        <span>Points · optional</span>
                        <Input
                          className="font-normal"
                          aria-label={`Ticket ${index + 1} points`}
                          type="number"
                          min={0}
                          max={100}
                          value={ticket.points ?? ""}
                          onChange={(e) =>
                            update(index, {
                              points:
                                e.target.value === ""
                                  ? null
                                  : Number(e.target.value),
                            })
                          }
                        />
                      </label>
                    </div>
                  </fieldset>
                ))}
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => cancel.mutate()}
                  disabled={!editable}
                >
                  Discard draft
                </Button>
                <Button
                  onClick={() => approve.mutate()}
                  disabled={
                    !editable ||
                    !draft.length ||
                    draft.some(
                      (t) =>
                        !t.title.trim() ||
                        !t.description.trim() ||
                        (t.points !== null &&
                          (!Number.isInteger(t.points) ||
                            t.points < 0 ||
                            t.points > 100)),
                    )
                  }
                >
                  {approve.isPending && <OrbitalLoader className="size-4" />}
                  Approve & create {draft.length} tickets
                </Button>
              </div>
            </>
          )}
          {run.status === "running" && (
            <Button
              variant="outline"
              onClick={() => cancel.mutate()}
              disabled={cancel.isPending}
            >
              <X className="size-4" />
              Cancel
            </Button>
          )}
          {run.status === "completed" && (
            <div className="space-y-2">
              {run.result.map((ticket) => (
                <Link
                  key={ticket.id}
                  to="/sprints/tickets"
                  search={{ team: run.teamId, q: `ORB-${ticket.number}` }}
                  className="type-body flex items-center justify-between gap-2 rounded-md p-2 hover:bg-accent/50"
                >
                  <span className="min-w-0 truncate">
                    ORB-{ticket.number} · {ticket.title}
                  </span>
                  <ArrowUpRight className="size-4 shrink-0" />
                </Link>
              ))}
              <Button
                variant="outline"
                render={
                  <Link
                    to="/sprints/board"
                    search={{ team: run.teamId, sprint: run.sprintId }}
                  />
                }
              >
                Open sprint board
              </Button>
            </div>
          )}
          {run.provider === "openai" && (
            <p className="type-caption text-muted-foreground">
              {run.usage.requests} model requests ·{" "}
              {run.usage.inputTokens.toLocaleString()} input /{" "}
              {run.usage.outputTokens.toLocaleString()} output tokens
            </p>
          )}
        </section>
      )}
    </div>
  );
}
