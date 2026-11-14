import { SidePanel } from "@/components/layout/side-panel";
import { LoadingSkeleton } from "@/components/loading";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { OptionPicker as Choice } from "@/components/ui/option-picker";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { RichMessage } from "@/features/chat/rich-message";
import { uniqueById } from "@/lib/collections";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import {
  sprintApi,
  type Sprint,
  type SprintState,
  type SprintTeam,
  type Ticket,
} from "./api";
import {
  bulkFields,
  bulkOptionsFor,
  bulkField as findBulkField,
  type BulkField,
} from "./bulk-options";
import { PlanningEditor as Editor } from "./planning-editor";
import { SprintBoard } from "./sprint-board";
import { NewTicketDialog } from "./ticket-page";
import { TicketStatusBadge } from "./ticket-status-badge";
import {
  paths,
  descriptions,
  singular,
  titles,
  type Editing,
  type Item,
  type Kind,
  type View,
} from "./view-config";

function sprintEnd(sprint: Sprint) {
  const date = new Date(`${sprint.startDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + sprint.durationDays - 1);
  return date.toISOString().slice(0, 10);
}
export default function SprintsPage({
  view: requestedView,
}: {
  view: View | "backlog";
}) {
  const isBacklog = requestedView === "backlog";
  const view: View = isBacklog ? "tickets" : requestedView;
  const navigate = useNavigate(),
    cache = useQueryClient();
  const search = useSearch({ strict: false });
  const teams = useQuery({
    queryKey: ["sprints", "teams"],
    queryFn: () => sprintApi<SprintTeam[]>("/teams"),
    refetchInterval: 10000,
  });
  const team =
    teams.data?.find((t) => t.id === search.team) ??
    (!search.team ? teams.data?.[0] : undefined);
  const teamId = team?.id ?? "";
  const state = useQuery({
    queryKey: ["sprints", teamId, "state"],
    queryFn: () => sprintApi<SprintState>(`/teams/${teamId}`),
    enabled: !!teamId,
    refetchInterval: 10000,
  });
  const filter = search.q ?? "";
  const defaultSprint =
    view === "board"
      ? (state.data?.sprints.find((item) => item.status === "active")?.id ??
        state.data?.sprints[0]?.id ??
        "none")
      : "all";
  const [sprint, setSprint] = useState(search.sprint ?? defaultSprint);
  useEffect(
    () => setSprint(search.sprint ?? defaultSprint),
    [search.sprint, teamId, defaultSprint],
  );
  const [editing, setEditing] = useState<Editing | null>(null),
    [deleting, setDeleting] = useState<{ kind: Kind; item: Item } | null>(null);
  const query = new URLSearchParams();
  if (filter.trim()) query.set("q", filter.trim());
  if (sprint !== "all") query.set("sprint", sprint);
  if (isBacklog) query.set("status", "backlog");
  const tickets = useInfiniteQuery({
    queryKey: ["sprints", teamId, "tickets", filter.trim(), sprint, isBacklog],
    initialPageParam: null as number | null,
    queryFn: ({ pageParam, signal }) =>
      sprintApi<{ items: Ticket[]; total: number; nextCursor: number | null }>(
        `/teams/${teamId}/tickets?${query}${pageParam ? `&before=${pageParam}` : ""}`,
        "GET",
        undefined,
        signal,
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: !!teamId && (view === "board" || view === "tickets"),
    refetchInterval: 10000,
  });
  const action = useMutation({
    mutationFn: ({
      kind,
      item,
      body,
      remove,
    }: {
      kind: Kind;
      item: Item;
      body?: unknown;
      remove?: boolean;
    }) =>
      sprintApi(
        `/teams/${teamId}/${kind}/${item.id}${remove ? `?revision=${item.revision}` : ""}`,
        remove ? "DELETE" : "PATCH",
        remove ? undefined : { ...(body as object), revision: item.revision },
      ),
    onSuccess: async () => {
      setDeleting(null);
      await cache.invalidateQueries({ queryKey: ["sprints"] });
    },
  });
  const items = uniqueById(tickets.data?.pages.flatMap((p) => p.items) ?? []);
  const [selected, setSelected] = useState<Map<string, number>>(new Map());
  const [bulkDialog, setBulkDialog] = useState<"update" | "delete" | null>(
    null,
  );
  const [bulkField, setBulkField] = useState<BulkField>("status");
  const [bulkValue, setBulkValue] = useState("planned");
  useEffect(() => {
    setSelected(new Map());
    setBulkDialog(null);
  }, [teamId, filter, sprint, isBacklog]);
  const bulk = useMutation({
    mutationFn: () =>
      sprintApi(`/teams/${teamId}/tickets/bulk`, "POST", {
        tickets: [...selected].map(([id, revision]) => ({ id, revision })),
        operation: bulkDialog,
        ...(bulkDialog === "update"
          ? {
              changes: { [bulkField]: bulkValue === "none" ? null : bulkValue },
            }
          : {}),
      }),
    onSuccess: async () => {
      setSelected(new Map());
      setBulkDialog(null);
      await cache.invalidateQueries({ queryKey: ["sprints"] });
    },
  });
  const toggleTicket = (item: Ticket) =>
    setSelected((previous) => {
      const next = new Map(previous);
      if (next.has(item.id)) next.delete(item.id);
      else if (next.size < 100) next.set(item.id, item.revision);
      return next;
    });
  const bulkOptions = bulkOptionsFor(bulkField, state.data);
  const [viewedId, setViewedId] = useState<string | null>(null);
  const viewed = items.find((item) => item.id === viewedId);
  useEffect(() => setViewedId(null), [teamId, view, filter, sprint]);
  const total = tickets.data?.pages[0]?.total ?? 0;
  const members = state.data?.members ?? [];
  function edit(kind: Kind, item?: Item, status?: Ticket["status"]) {
    action.reset();
    if (kind === "tickets" && item) {
      void navigate({
        to: "/sprints/teams/$teamId/tickets/$ticketId",
        params: { teamId, ticketId: item?.id ?? "new" },
        search: { edit: true, status },
      });
      return;
    }
    setEditing({ kind, item, status });
  }
  function remove(kind: Kind, item: Item) {
    action.reset();
    setDeleting({ kind, item });
  }
  function move(item: Ticket, status: string) {
    if (item.status !== status)
      action.mutate({ kind: "tickets", item, body: { status } });
  }
  const error =
    teams.error ??
    state.error ??
    (view === "board" || view === "tickets" ? tickets.error : null) ??
    action.error;
  const canManage = team?.role === "admin";
  const teamPicker = (
    <Choice
      className="w-56 max-w-full"
      value={teamId}
      options={(teams.data ?? []).map((t) => ({
        value: t.id,
        label: t.name,
      }))}
      label="Select Team"
      disabled={!teams.data?.length}
      onChange={(value) => {
        setSprint("all");
        setEditing(null);
        setDeleting(null);
        void navigate({
          to: isBacklog ? "/sprints/backlog" : paths[view],
          search: { team: value },
        });
      }}
    />
  );
  return (
    <div
      className={`flex min-h-0 flex-1 flex-col gap-6 p-6 ${view === "board" ? "overflow-hidden" : "overflow-y-auto"}`}
    >
      <SidePanel
        id="ticket-details"
        topInset="calc(3.5rem + 1.5rem)"
        title={viewed ? `ORB-${viewed.number}` : "Ticket"}
        width="30rem"
        open={!!viewed}
        onOpenChange={(open) => {
          if (!open) setViewedId(null);
        }}
      >
        {viewed && (
          <div className="space-y-6 p-4">
            <div className="space-y-3">
              <h2 className="type-section-title break-words">{viewed.title}</h2>
              <Button
                variant="link"
                className="h-auto p-0"
                onClick={() =>
                  void navigate({
                    to: "/sprints/teams/$teamId/tickets/$ticketId",
                    params: { teamId, ticketId: viewed.id },
                  })
                }
              >
                Open full ticket and comments
              </Button>
              <div className="flex items-center justify-between gap-3">
                <TicketStatusBadge status={viewed.status} />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setViewedId(null);
                    edit("tickets", viewed);
                  }}
                >
                  <Pencil />
                  Edit ticket
                </Button>
              </div>
            </div>
            <dl className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-x-4 gap-y-3 type-body">
              <dt className="text-muted-foreground">Type</dt>
              <dd className="capitalize">{viewed.type}</dd>
              <dt className="text-muted-foreground">Priority</dt>
              <dd className="capitalize">{viewed.priority}</dd>
              <dt className="text-muted-foreground">Assignee</dt>
              <dd className="flex min-w-0 items-center gap-2">
                {viewed.assigneeId && (
                  <ProfileAvatar
                    size="sm"
                    name={
                      members.find((m) => m.id === viewed.assigneeId)?.name ??
                      "Former member"
                    }
                    image={
                      members.find((m) => m.id === viewed.assigneeId)?.image
                    }
                  />
                )}
                <span className="truncate">
                  {members.find((m) => m.id === viewed.assigneeId)?.name ??
                    (viewed.assigneeId ? "Former member" : "Unassigned")}
                </span>
              </dd>
              <dt className="text-muted-foreground">Sprint</dt>
              <dd>
                {state.data?.sprints.find((s) => s.id === viewed.sprintId)
                  ?.name ?? "None"}
              </dd>
              <dt className="text-muted-foreground">Fix version</dt>
              <dd>
                {state.data?.versions.find((v) => v.id === viewed.fixVersionId)
                  ?.name ?? "None"}
              </dd>
              <dt className="text-muted-foreground">Points</dt>
              <dd>{viewed.points ?? "Not estimated"}</dd>
            </dl>
            <section className="space-y-2">
              <h3 className="type-label">Description</h3>
              <RichMessage
                body={viewed.description || "No description."}
                content={viewed.descriptionContent}
              />
            </section>
          </div>
        )}
      </SidePanel>
      <Dialog
        open={!!bulkDialog}
        onOpenChange={(open) => {
          if (!open && !bulk.isPending) setBulkDialog(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {bulkDialog === "delete"
                ? "Delete selected tickets?"
                : "Edit selected tickets"}
            </DialogTitle>
            <DialogDescription>
              {bulkDialog === "delete"
                ? `Permanently delete ${selected.size} tickets. This cannot be undone.`
                : `Apply a change to ${selected.size} tickets. Other fields stay the same.`}
            </DialogDescription>
          </DialogHeader>
          {bulkDialog === "update" && (
            <div className="flex flex-wrap gap-3">
              <Choice
                label="Field to update"
                value={bulkField}
                options={[...bulkFields]}
                onChange={(value) => {
                  const field = findBulkField(value);
                  if (!field) return;
                  setBulkField(field.value);
                  setBulkValue(field.initial);
                }}
                disabled={bulk.isPending}
              />
              <Choice
                label="New value"
                value={bulkValue}
                options={bulkOptions}
                onChange={setBulkValue}
                disabled={bulk.isPending}
              />
            </div>
          )}
          {bulk.error && (
            <p role="alert" className="type-body text-destructive">
              {bulk.error.message}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              disabled={bulk.isPending}
              onClick={() => setBulkDialog(null)}
            >
              Cancel
            </Button>
            <Button
              disabled={bulk.isPending || !selected.size}
              onClick={() => bulk.mutate()}
            >
              {bulk.isPending
                ? "Saving…"
                : bulkDialog === "delete"
                  ? "Delete tickets"
                  : "Apply changes"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <h1 className="type-page-title">
            {isBacklog ? "Backlog" : titles[view]}
          </h1>
          <p className="type-body text-muted-foreground">
            {descriptions[view]}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {((view !== "board" && view !== "tickets") || !team || !state.data) &&
            teamPicker}
          {!!team && (view === "board" || view === "tickets" || canManage) && (
            <Button onClick={() => edit(view === "board" ? "tickets" : view)}>
              <Plus />
              New {view === "board" ? "ticket" : singular[view]}
            </Button>
          )}
        </div>
      </div>
      {error && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="type-body text-destructive">
            {error.message}
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void cache.invalidateQueries({ queryKey: ["sprints"] })
            }
          >
            Reload
          </Button>
        </div>
      )}
      {teams.isPending && (
        <LoadingSkeleton variant="table" label="Loading Teams" />
      )}
      {!teams.isPending && !teams.isError && !team && (
        <p className="type-body text-muted-foreground">
          {search.team
            ? "This Team is unavailable. Choose another Team."
            : "Join or create a Team in Conversations to start planning work."}
        </p>
      )}
      {!!team && state.isPending && (
        <LoadingSkeleton
          variant={view === "board" ? "board" : "table"}
          label="Loading Team planning"
        />
      )}
      {team && state.data && (
        <>
          {(view === "board" || view === "tickets") && (
            <>
              <div className="flex flex-wrap items-center gap-3">
                {teamPicker}
                {filter && (
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label="Clear ticket search filter"
                    onClick={() =>
                      void navigate({
                        to: isBacklog ? "/sprints/backlog" : "/sprints/tickets",
                        search: { team: teamId },
                      })
                    }
                  >
                    {filter} · Clear
                  </Button>
                )}
                <Choice
                  className="w-56 max-w-full"
                  value={sprint}
                  label="Filter sprint"
                  onChange={setSprint}
                  options={[
                    ...(view === "board"
                      ? []
                      : [
                          { value: "all", label: "All sprints" },
                          { value: "none", label: "No sprint" },
                        ]),
                    ...state.data.sprints.map((s) => ({
                      value: s.id,
                      label: s.name,
                    })),
                  ]}
                />
                <span className="type-caption text-muted-foreground">
                  {total} {total === 1 ? "ticket" : "tickets"}
                </span>
              </div>
              {tickets.isPending && (
                <LoadingSkeleton
                  variant={view === "board" ? "board" : "table"}
                  label="Loading tickets"
                />
              )}
              {view === "board" ? (
                <SprintBoard
                  items={items}
                  members={members}
                  pending={action.isPending}
                  onMove={move}
                  onOpen={setViewedId}
                  onCreate={(status) => edit("tickets", undefined, status)}
                />
              ) : (
                <div className="space-y-3">
                  {!!selected.size && (
                    <div
                      className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 p-2"
                      role="region"
                      aria-label="Bulk ticket actions"
                    >
                      <span className="type-label mr-auto">
                        {selected.size} selected
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          bulk.reset();
                          setBulkDialog("update");
                        }}
                      >
                        Edit selected
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          bulk.reset();
                          setBulkDialog("delete");
                        }}
                      >
                        Delete selected
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setSelected(new Map())}
                      >
                        Clear selection
                      </Button>
                    </div>
                  )}
                  <div className="rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-10">
                            <input
                              type="checkbox"
                              aria-label="Select loaded tickets"
                              checked={
                                !!items.length &&
                                items.every((item) => selected.has(item.id))
                              }
                              ref={(node) => {
                                if (node)
                                  node.indeterminate =
                                    items.some((item) =>
                                      selected.has(item.id),
                                    ) &&
                                    !items.every((item) =>
                                      selected.has(item.id),
                                    );
                              }}
                              onChange={(e) =>
                                setSelected(
                                  e.target.checked
                                    ? new Map(
                                        items
                                          .slice(0, 100)
                                          .map((item) => [
                                            item.id,
                                            item.revision,
                                          ]),
                                      )
                                    : new Map(),
                                )
                              }
                              className="size-4 accent-current"
                            />
                          </TableHead>
                          {[
                            "Ticket",
                            "Status",
                            "Priority",
                            "Assignee",
                            "Sprint",
                            "Fix version",
                            "Actions",
                          ].map((title) => (
                            <TableHead key={title}>{title}</TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {items.map((item) => (
                          <TableRow
                            key={item.id}
                            data-state={
                              selected.has(item.id) ? "selected" : undefined
                            }
                          >
                            <TableCell>
                              <input
                                type="checkbox"
                                aria-label={`Select ORB-${item.number}`}
                                checked={selected.has(item.id)}
                                onChange={() => toggleTicket(item)}
                                className="size-4 accent-current"
                              />
                            </TableCell>
                            <TableCell>
                              <button
                                className="type-label flex max-w-sm flex-col items-start text-left hover:underline"
                                onClick={() => setViewedId(item.id)}
                              >
                                <span className="type-caption text-muted-foreground">
                                  ORB-{item.number}
                                </span>
                                <span className="line-clamp-2 break-words">
                                  {item.title}
                                </span>
                              </button>
                            </TableCell>
                            <TableCell>
                              <TicketStatusBadge status={item.status} />
                            </TableCell>
                            <TableCell>{item.priority}</TableCell>
                            <TableCell>
                              {members.find((m) => m.id === item.assigneeId)
                                ?.name ??
                                (item.assigneeId
                                  ? "Former member"
                                  : "Unassigned")}
                            </TableCell>
                            <TableCell>
                              {state.data.sprints.find(
                                (s) => s.id === item.sprintId,
                              )?.name ?? "—"}
                            </TableCell>
                            <TableCell>
                              {state.data.versions.find(
                                (v) => v.id === item.fixVersionId,
                              )?.name ?? "—"}
                            </TableCell>
                            <TableCell>
                              <div className="flex gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Edit ORB-${item.number}`}
                                  onClick={() => edit("tickets", item)}
                                >
                                  <Pencil />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Delete ORB-${item.number}`}
                                  onClick={() => remove("tickets", item)}
                                >
                                  <Trash2 />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                        {!items.length && !tickets.isPending && (
                          <TableRow>
                            <TableCell
                              colSpan={8}
                              className="py-10 text-center text-muted-foreground"
                            >
                              No tickets match this view.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}
              {tickets.hasNextPage && (
                <div className="flex items-center gap-3">
                  <Button
                    variant="outline"
                    disabled={tickets.isFetchingNextPage}
                    onClick={() => void tickets.fetchNextPage()}
                  >
                    Load more tickets
                  </Button>
                  <span className="type-caption text-muted-foreground">
                    Showing {items.length} of {total}
                  </span>
                </div>
              )}
            </>
          )}
          {(view === "sprints" || view === "versions") && (
            <>
              <div className="rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>
                        {view === "sprints" ? "Dates" : "Release date"}
                      </TableHead>
                      {view === "sprints" && <TableHead>Length</TableHead>}
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(view === "sprints"
                      ? state.data.sprints
                      : state.data.versions
                    ).map((item) => (
                      <TableRow key={item.id}>
                        <TableCell>
                          <p className="type-label">{item.name}</p>
                          <p className="type-caption line-clamp-2 max-w-lg text-muted-foreground">
                            {"goal" in item ? item.goal : item.description}
                          </p>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{item.status}</Badge>
                        </TableCell>
                        <TableCell>
                          {"startDate" in item
                            ? `${item.startDate} – ${sprintEnd(item)}`
                            : (item.releaseDate ?? "—")}
                        </TableCell>
                        {"durationDays" in item && (
                          <TableCell>{item.durationDays} days</TableCell>
                        )}
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            {canManage && (
                              <>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Edit ${item.name}`}
                                  onClick={() => edit(view, item)}
                                >
                                  <Pencil />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Delete ${item.name}`}
                                  onClick={() => remove(view, item)}
                                >
                                  <Trash2 />
                                </Button>
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                    {!(
                      view === "sprints"
                        ? state.data.sprints
                        : state.data.versions
                    ).length && (
                      <TableRow>
                        <TableCell
                          colSpan={view === "sprints" ? 5 : 4}
                          className="py-10 text-center text-muted-foreground"
                        >
                          No {view === "sprints" ? "sprints" : "fix versions"}{" "}
                          yet.{!canManage && " A Team admin can create one."}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              {!canManage && (
                <p className="type-caption text-muted-foreground">
                  Team admins manage sprints and fix versions. All members can
                  view and assign them to tickets.
                </p>
              )}
            </>
          )}
        </>
      )}
      {editing &&
        team &&
        state.data &&
        (editing.kind === "tickets" ? (
          <NewTicketDialog
            key={`${teamId}-${editing.status ?? "new"}`}
            teamId={teamId}
            state={state.data}
            initialStatus={editing.status}
            onClose={() => setEditing(null)}
          />
        ) : (
          <Editor
            editing={editing}
            teamId={teamId}
            close={() => setEditing(null)}
          />
        ))}
      <Dialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open && !action.isPending) setDeleting(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Delete {deleting ? singular[deleting.kind] : "item"}?
            </DialogTitle>
            <DialogDescription>
              {deleting?.kind === "tickets"
                ? "This ticket will be permanently deleted."
                : "Tickets will be kept, and their association with this item will be cleared."}
            </DialogDescription>
          </DialogHeader>
          {action.error && (
            <p role="alert" className="type-body text-destructive">
              {action.error.message}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              disabled={action.isPending}
              onClick={() => setDeleting(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={action.isPending}
              onClick={() =>
                deleting && action.mutate({ ...deleting, remove: true })
              }
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
