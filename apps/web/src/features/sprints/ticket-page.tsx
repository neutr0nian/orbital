import { ticketTypes, ticketPriorities } from "@teamspace/shared";
import { LoadingSkeleton, OrbitalLoader } from "@/components/loading";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { OptionPicker } from "@/components/ui/option-picker";
import { ChatComposer, type ChatDraft } from "@/features/chat/chat-composer";
import {
  ChatDaySeparator,
  ChatMessageLayout,
} from "@/features/chat/chat-layout";
import { startsMessageDay } from "@/features/chat/message-dates";
import { RichMessage } from "@/features/chat/rich-message";
import { authClient } from "@/lib/auth";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  Link,
  useBlocker,
  useNavigate,
  useParams,
  useSearch,
} from "@tanstack/react-router";
import type {
  ChatDocument,
  SprintState,
  Ticket,
  TicketComment,
} from "@teamspace/shared";
import { statusLabels, ticketStatuses } from "@teamspace/shared";
import { Pencil } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { sprintApi } from "./api";
import { TicketStatusBadge } from "./ticket-status-badge";
const label = (value: string) =>
  value.replaceAll("_", " ").replace(/^./, (s) => s.toUpperCase());
function documentFromText(text: string): ChatDocument {
  return {
    type: "doc",
    content: text.split("\n").map((text) => ({
      type: "paragraph",
      ...(text ? { content: [{ type: "text", text }] } : {}),
    })),
  };
}
export default function TicketPage() {
  const params = useParams({ strict: false }),
    search = useSearch({ strict: false }),
    navigate = useNavigate();
  const teamId = params.teamId ?? "",
    ticketId = params.ticketId ?? "",
    isNew = ticketId === "new",
    editing = isNew || !!search.edit;
  const state = useQuery({
    queryKey: ["sprints", teamId, "state"],
    queryFn: () => sprintApi<SprintState>(`/teams/${teamId}`),
    enabled: !!teamId,
  });
  const query = useQuery({
    queryKey: ["sprints", teamId, "ticket", ticketId],
    queryFn: () => sprintApi<Ticket>(`/teams/${teamId}/tickets/${ticketId}`),
    enabled: !!teamId && !isNew,
    refetchInterval: editing ? false : 10000,
  });
  if (state.isPending || (!isNew && query.isPending))
    return <LoadingSkeleton variant="editor" label="Loading ticket" />;
  if (state.error || query.error || (!isNew && !query.data))
    return (
      <div className="space-y-3 p-6">
        <p role="alert" className="type-body">
          {state.error?.message ?? query.error?.message ?? "Ticket not found."}
        </p>
        <Button
          variant="outline"
          render={<Link to="/sprints/tickets" search={{ team: teamId }} />}
        >
          Back to tickets
        </Button>
      </div>
    );
  const ticket = query.data,
    details = state.data!;
  return (
    <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="type-title">
            {isNew ? "New ticket" : `ORB-${ticket!.number}`}
          </h1>
        </div>
        {!editing && (
          <Button
            variant="outline"
            onClick={() =>
              void navigate({
                to: "/sprints/teams/$teamId/tickets/$ticketId",
                params: { teamId, ticketId },
                search: { edit: true },
              })
            }
          >
            <Pencil />
            Edit ticket
          </Button>
        )}
      </header>
      {editing ? (
        <TicketEditor
          key={ticketId}
          teamId={teamId}
          ticket={ticket}
          state={details}
          initialStatus={search.status}
          onSaved={(id) =>
            void navigate({
              to: "/sprints/teams/$teamId/tickets/$ticketId",
              params: { teamId, ticketId: id },
              replace: true,
            })
          }
          onCancel={() =>
            isNew
              ? void navigate({
                  to: "/sprints/tickets",
                  search: { team: teamId },
                })
              : void navigate({
                  to: "/sprints/teams/$teamId/tickets/$ticketId",
                  params: { teamId, ticketId },
                })
          }
        />
      ) : (
        <div className="grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_18rem]">
          <section className="min-w-0 space-y-5">
            <h2 className="type-page-title break-words">{ticket!.title}</h2>
            <div className="space-y-2">
              <h3 className="type-label">Description</h3>
              <RichMessage
                body={ticket!.description || "No description."}
                content={ticket!.descriptionContent}
              />
            </div>
          </section>
          <dl className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-3 rounded-lg border p-4 type-body">
            <dt className="text-muted-foreground">Status</dt>
            <dd>
              <TicketStatusBadge status={ticket!.status} />
            </dd>
            <dt className="text-muted-foreground">Type</dt>
            <dd>{label(ticket!.type)}</dd>
            <dt className="text-muted-foreground">Priority</dt>
            <dd>{label(ticket!.priority)}</dd>
            <dt className="text-muted-foreground">Assignee</dt>
            <dd>
              {ticket!.assigneeId
                ? details.members
                    .filter((m) => m.id === ticket!.assigneeId)
                    .map((m) => (
                      <span key={m.id} className="flex items-center gap-2">
                        <ProfileAvatar
                          name={m.name}
                          image={m.image}
                          size="sm"
                          showNameOnHover
                        />
                        <span className="truncate">{m.name}</span>
                      </span>
                    ))
                : "Unassigned"}
            </dd>
            <dt className="text-muted-foreground">Sprint</dt>
            <dd>
              {details.sprints.find((s) => s.id === ticket!.sprintId)?.name ??
                "None"}
            </dd>
            <dt className="text-muted-foreground">Fix version</dt>
            <dd>
              {details.versions.find((v) => v.id === ticket!.fixVersionId)
                ?.name ?? "None"}
            </dd>
            <dt className="text-muted-foreground">Points</dt>
            <dd>{ticket!.points ?? "Not estimated"}</dd>
          </dl>
        </div>
      )}
      {!isNew && <TicketComments teamId={teamId} ticketId={ticketId} />}
    </div>
  );
}
export function TicketEditor({
  teamId,
  ticket,
  state,
  onSaved,
  onCancel,
  initialStatus,
  compact = false,
  onDirtyChange,
  onBusyChange,
}: {
  teamId: string;
  ticket?: Ticket;
  state: SprintState;
  onSaved: (id: string) => void;
  onCancel: () => void;
  initialStatus?: string;
  compact?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const cache = useQueryClient(),
    [title, setTitle] = useState(ticket?.title ?? ""),
    [description, setDescription] = useState<ChatDraft>({
      body: ticket?.description ?? "",
      content:
        ticket?.descriptionContent ??
        documentFromText(ticket?.description ?? ""),
    });
  const [values, setValues] = useState({
    status:
      ticket?.status ??
      (ticketStatuses.includes(initialStatus as Ticket["status"])
        ? initialStatus
        : "backlog"),
    type: ticket?.type ?? "task",
    priority: ticket?.priority ?? "medium",
    assigneeId: ticket?.assigneeId ?? "none",
    sprintId: ticket?.sprintId ?? "none",
    fixVersionId: ticket?.fixVersionId ?? "none",
    points: ticket?.points == null ? "" : String(ticket.points),
  });
  const [uploading, setUploading] = useState(false);
  const initialFields = useRef(JSON.stringify({ title, values }));

  const [documentChanged, setDocumentChanged] = useState(false);
  const saved = useRef(false);
  const dirty =
    documentChanged ||
    JSON.stringify({ title, values }) !== initialFields.current;
  const blocker = useBlocker({
    shouldBlockFn: () => !saved.current && (dirty || uploading),
    enableBeforeUnload: () => !saved.current && (dirty || uploading),
    withResolver: true,
  });
  const revision = useRef(ticket?.revision),
    initialDescription = useRef({
      id: ticket?.id ?? "new-ticket",
      text: description.body,
      content: description.content,
    });
  const save = useMutation({
    mutationFn: () =>
      sprintApi<Ticket>(
        `/teams/${teamId}/tickets${ticket ? `/${ticket.id}` : ""}`,
        ticket ? "PATCH" : "POST",
        {
          title,
          description: description.body,
          descriptionContent: description.content,
          status: values.status,
          type: values.type,
          priority: values.priority,
          assigneeId: values.assigneeId === "none" ? null : values.assigneeId,
          sprintId: values.sprintId === "none" ? null : values.sprintId,
          fixVersionId:
            values.fixVersionId === "none" ? null : values.fixVersionId,
          points: values.points === "" ? null : Number(values.points),
          ...(ticket ? { revision: revision.current } : {}),
        },
      ),
    onSuccess: async (value) => {
      saved.current = true;
      await Promise.all(
        ["sprints", "home"].map((key) =>
          cache.invalidateQueries({ queryKey: [key] }),
        ),
      );
      onSaved(value.id);
    },
  });
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  useEffect(
    () => onBusyChange?.(save.isPending || uploading),
    [save.isPending, uploading, onBusyChange],
  );
  function choice(
    key: keyof typeof values,
    name: string,
    options: { value: string; label: string; searchText?: string }[],
  ) {
    return (
      <div className="min-w-0 space-y-2">
        <span className="type-label">{name}</span>
        <OptionPicker
          label={name}
          searchable={key === "assigneeId"}
          value={values[key] ?? ""}
          onChange={(value) => setValues((v) => ({ ...v, [key]: value }))}
          options={options}
          disabled={save.isPending}
        />
      </div>
    );
  }
  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!save.isPending && !uploading) save.mutate();
      }}
    >
      <fieldset
        disabled={save.isPending}
        className={`grid min-w-0 w-full items-start gap-6 ${compact ? "" : "xl:grid-cols-[minmax(0,1fr)_18rem]"}`}
      >
        <section className="min-w-0 space-y-5">
          <label className="type-label block space-y-2">
            <span>Title</span>
            <Input
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
          </label>
          <div className="space-y-2">
            <h2 className="type-label">Description</h2>
            <ChatComposer
              variant="document"
              reply={false}
              pending={save.isPending}
              error={null}
              resetKey={0}
              label="Ticket description"
              placeholder="Describe the work…"
              draft={initialDescription.current}
              onSend={() => {}}
              onChange={(value) => {
                setDocumentChanged(
                  JSON.stringify(value.content) !==
                    JSON.stringify(initialDescription.current.content),
                );
                setDescription(value);
              }}
              onUploadingChange={setUploading}
              imageScope={ticket ? { ticketId: ticket.id } : undefined}
            />
          </div>
        </section>
        <aside
          className={`grid w-full min-w-0 gap-4 sm:grid-cols-2 ${compact ? "" : "xl:grid-cols-1"}`}
        >
          {choice(
            "status",
            "Status",
            ticketStatuses.map((value) => ({
              value,
              label: statusLabels[value],
            })),
          )}
          {choice(
            "type",
            "Type",
            ticketTypes.map((value) => ({
              value,
              label: label(value),
            })),
          )}
          {choice(
            "priority",
            "Priority",
            ticketPriorities.map((value) => ({
              value,
              label: label(value),
            })),
          )}
          {choice("assigneeId", "Assignee", [
            { value: "none", label: "Unassigned" },
            ...state.members.map((m) => ({
              value: m.id,
              label: m.name,
              searchText: m.email,
            })),
          ])}
          {choice("sprintId", "Sprint", [
            { value: "none", label: "No sprint" },
            ...state.sprints.map((m) => ({ value: m.id, label: m.name })),
          ])}
          {choice("fixVersionId", "Fix version", [
            { value: "none", label: "No fix version" },
            ...state.versions.map((m) => ({ value: m.id, label: m.name })),
          ])}
          <label className="type-label space-y-2">
            <span>Story points</span>
            <Input
              type="number"
              min={0}
              max={100}
              step={1}
              value={values.points}
              onChange={(e) =>
                setValues((v) => ({ ...v, points: e.target.value }))
              }
            />
          </label>
        </aside>
      </fieldset>
      {save.error && (
        <p role="alert" className="type-body text-destructive">
          {save.error.message} Your edits are kept.
        </p>
      )}
      <div className="flex justify-start gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={save.isPending}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending || uploading}>
          {save.isPending && <OrbitalLoader className="size-4" />}
          {ticket ? "Save changes" : "Create ticket"}
        </Button>
      </div>
      <Dialog
        open={blocker.status === "blocked"}
        onOpenChange={(open) => {
          if (!open) blocker.reset?.();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Discard ticket edits?</DialogTitle>
            <DialogDescription>
              Your unsaved changes will be lost.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => blocker.reset?.()}
            >
              Keep editing
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => blocker.proceed?.()}
            >
              Discard changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}
export function NewTicketDialog({
  teamId,
  state,
  initialStatus,
  onClose,
}: {
  teamId: string;
  state: SprintState;
  initialStatus?: string;
  onClose: () => void;
}) {
  const [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(false),
    [discard, setDiscard] = useState(false);
  function requestClose() {
    if (!busy) {
      if (dirty) setDiscard(true);
      else onClose();
    }
  }
  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) requestClose();
        }}
      >
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>New ticket</DialogTitle>
            <DialogDescription>
              Define the work and plan its delivery.
            </DialogDescription>
          </DialogHeader>
          <TicketEditor
            compact
            teamId={teamId}
            state={state}
            initialStatus={initialStatus}
            onSaved={onClose}
            onCancel={requestClose}
            onDirtyChange={setDirty}
            onBusyChange={setBusy}
          />
        </DialogContent>
      </Dialog>
      <Dialog open={discard} onOpenChange={setDiscard}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Discard ticket edits?</DialogTitle>
            <DialogDescription>
              Your unsaved changes will be lost.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDiscard(false)}>
              Keep editing
            </Button>
            <Button variant="destructive" onClick={onClose}>
              Discard changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
function TicketComments({
  teamId,
  ticketId,
}: {
  teamId: string;
  ticketId: string;
}) {
  const cache = useQueryClient(),
    { data: session } = authClient.useSession(),
    [resetKey, setResetKey] = useState(0),
    retry = useRef<{ key: string; id: string } | undefined>(undefined);
  const comments = useInfiniteQuery({
    queryKey: ["sprints", teamId, "ticket-comments", ticketId],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      sprintApi<{ items: TicketComment[]; nextCursor: string | null }>(
        `/teams/${teamId}/tickets/${ticketId}/comments${pageParam ? `?before=${pageParam}` : ""}`,
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    refetchInterval: 10000,
  });
  const post = useMutation({
    mutationFn: (value: ChatDraft) => {
      const key = JSON.stringify(value);
      if (retry.current?.key !== key)
        retry.current = { key, id: crypto.randomUUID() };
      return sprintApi(
        `/teams/${teamId}/tickets/${ticketId}/comments`,
        "POST",
        { ...value, clientId: retry.current.id },
      );
    },
    onSuccess: async () => {
      retry.current = undefined;
      setResetKey((v) => v + 1);
      await cache.invalidateQueries({
        queryKey: ["sprints", teamId, "ticket-comments", ticketId],
      });
    },
  });
  const items = [
    ...new Map(
      (
        comments.data?.pages
          .slice()
          .reverse()
          .flatMap((p) => p.items) ?? []
      ).map((c) => [c.id, c]),
    ).values(),
  ];
  return (
    <section className="space-y-3 border-t pt-6" aria-label="Ticket comments">
      <h2 className="type-section-title">Comments</h2>
      {comments.isPending ? (
        <LoadingSkeleton variant="chat" label="Loading comments" />
      ) : comments.error ? (
        <p role="alert" className="type-body text-destructive">
          {comments.error.message}
        </p>
      ) : (
        <>
          {comments.hasNextPage && (
            <Button
              variant="outline"
              disabled={comments.isFetchingNextPage}
              onClick={() => void comments.fetchNextPage()}
            >
              Load older comments
            </Button>
          )}
          {!items.length && (
            <p className="type-body text-muted-foreground">
              No comments yet. Start the conversation.
            </p>
          )}
          <div className="space-y-1">
            {items.map((comment, index) => (
              <Fragment key={comment.id}>
                {startsMessageDay(
                  comment.createdAt,
                  items[index - 1]?.createdAt,
                ) && <ChatDaySeparator date={comment.createdAt} />}
                <ChatMessageLayout
                  name={comment.authorName}
                  own={comment.authorId === session?.user.id}
                  date={comment.createdAt}
                  avatar={
                    <ProfileAvatar
                      name={comment.authorName}
                      image={comment.authorImage}
                    />
                  }
                >
                  <RichMessage body={comment.body} content={comment.content} />
                </ChatMessageLayout>
              </Fragment>
            ))}
          </div>
        </>
      )}
      <ChatComposer
        reply={false}
        pending={post.isPending}
        error={post.error}
        resetKey={resetKey}
        label="Write a comment"
        placeholder="Write a comment…"
        imageScope={{ ticketId }}
        onSend={(value) => post.mutate(value)}
      />
    </section>
  );
}
