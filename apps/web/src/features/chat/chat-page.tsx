import { LoadingSkeleton, OrbitalLoader } from "@/components/loading";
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
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useCalls } from "@/features/calls/calls-provider";
import { authClient } from "@/lib/auth";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import {
  CalendarClock,
  MessageSquare,
  Star as MessageStar,
  MoreHorizontal,
  Phone,
  Users,
} from "lucide-react";
import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import { api, type Message, type Page, type Team } from "./api";
import { ChatComposer, type ChatDraft } from "./chat-composer";
import { ChatDaySeparator, ChatHeader, ChatHistory } from "./chat-layout";
import { useChat } from "./chat-provider";
import { ChatToolsPanel } from "./chat-tools-panel";
import { startsMessageDay } from "./message-dates";
import { MessageRow } from "./message-row";
import { PresenceStatus } from "./presence-status";
import { TeamOrbPolicy } from "./team-orb-policy";
import { useReadVisibleMessages } from "./use-read-visible-messages";
import { UserSearch } from "./user-search";
function ErrorText({ error }: { error: Error | null }) {
  return error ? (
    <p role="alert" className="type-body text-destructive">
      {error.message}
    </p>
  ) : null;
}
export default function ChatPage() {
  const { list, connected } = useChat();
  const calls = useCalls();
  const search = useSearch({ strict: false });
  const active = list.data?.find((c) => c.id === search.conversation);
  const [settings, setSettings] = useState(false);
  const [tools, setTools] = useState<"pins" | null>(null);
  const [requestedThread, setRequestedThread] = useState<Message | null>(null);
  const handledNotification = useRef<string | null>(null);
  const navigate = useNavigate();
  useEffect(() => {
    setSettings(false);
    setTools(null);
    setRequestedThread(null);
  }, [active?.id]);
  const notificationTarget = useQuery({
    queryKey: ["chat", "notification-target", active?.id, search.message],
    enabled: !!active && !!search.message,
    retry: 1,
    queryFn: async () => {
      const message = await api<Message>(
        `/conversations/${active!.id}/messages/${search.message}`,
      );
      const root = message.parentMessageId
        ? await api<Message>(
            `/conversations/${active!.id}/messages/${message.parentMessageId}`,
          )
        : message;
      return { message, root };
    },
  });
  useEffect(() => {
    if (!search.message) {
      handledNotification.current = null;
      return;
    }
    const key = `${active?.id}:${search.message}`;
    if (notificationTarget.data && handledNotification.current !== key) {
      handledNotification.current = key;
      if (
        notificationTarget.data.message.parentMessageId ||
        notificationTarget.data.root.replyCount > 0
      )
        setRequestedThread(notificationTarget.data.root);
    }
  }, [notificationTarget.data, search.message, active?.id]);
  if (!active && list.isPending)
    return <LoadingSkeleton variant="chat" label="Loading conversations" />;
  if (!active)
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <MessageSquare
          className="size-6 text-muted-foreground"
          aria-hidden="true"
        />
        <h1 className="type-section-title">Conversations</h1>
        <p className="type-body text-muted-foreground">
          {list.isPending
            ? "Loading conversations…"
            : search.conversation
              ? "This conversation is no longer available."
              : "Choose a conversation from the sidebar, or use + to start one."}
        </p>
        <ErrorText error={list.error} />
      </div>
    );
  return (
    <section className="flex min-h-0 flex-1 flex-col" aria-label={active.name}>
      <ChatHeader
        title={active.name}
        avatar={
          active.kind === "team" ? (
            <Users className="size-5 shrink-0" aria-hidden="true" />
          ) : (
            <ProfileAvatar name={active.name} image={active.image} />
          )
        }
        subtitle={
          <>
            {active.kind === "direct" && (
              <PresenceStatus conversation={active} />
            )}
            {(active.kind === "team" || !connected) && (
              <p className="type-caption text-muted-foreground">
                {active.kind === "team" ? "Team" : ""}
                {!connected
                  ? active.kind === "team"
                    ? " · Reconnecting…"
                    : "Reconnecting…"
                  : ""}
              </p>
            )}
          </>
        }
        actions={
          <>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Start voice call"
              disabled={calls.list.data?.configured === false}
              onClick={() =>
                calls.openComposer({
                  conversationId: active.id,
                  title: active.name,
                })
              }
            >
              <Phone />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Schedule a call"
              onClick={() =>
                calls.openComposer({
                  conversationId: active.id,
                  title: active.name,
                  schedule: true,
                })
              }
            >
              <CalendarClock />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Starred messages"
              onClick={() => setTools("pins")}
            >
              <MessageStar />
            </Button>
            {active.teamId && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="More chat options"
                title="Members & settings"
                onClick={() => setSettings(true)}
              >
                <MoreHorizontal />
              </Button>
            )}
          </>
        }
      />

      {notificationTarget.error && (
        <div className="px-6 py-2">
          <ErrorText error={notificationTarget.error} />
        </div>
      )}
      <MessageThread
        key={active.id}
        id={active.id}
        requestedThread={requestedThread}
        focusedMessage={notificationTarget.data?.message}
        onThreadClose={() => setRequestedThread(null)}
      />
      <ChatToolsPanel
        id={active.id}
        mode={tools}
        onClose={() => setTools(null)}
        onSelect={setRequestedThread}
      />
      {active.teamId && (
        <Sheet open={settings} onOpenChange={setSettings}>
          <SheetContent side="right" className="w-full sm:max-w-lg">
            <SheetHeader>
              <SheetTitle>Members & settings</SheetTitle>
              <SheetDescription>{active.name}</SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
              <TeamSettings
                key={active.teamId}
                id={active.teamId}
                onRemoved={() => {
                  setSettings(false);
                  void navigate({ to: "/chat", search: {} });
                }}
              />
            </div>
          </SheetContent>
        </Sheet>
      )}
    </section>
  );
}
function MessageThread({
  id,
  parent,
  requestedThread,
  focusedMessage,
  onThreadClose,
}: {
  id: string;
  parent?: Message;
  requestedThread?: Message | null;
  focusedMessage?: Message;
  onThreadClose?: () => void;
}) {
  const [thread, setThread] = useState<Message | null>(null);
  useEffect(() => {
    if (requestedThread) setThread(requestedThread);
  }, [requestedThread]);
  const [openError, setOpenError] = useState<Error | null>(null);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const openSequence = useRef(0);
  const scrolledMessage = useRef<string | null>(null);
  async function openMessageThread(message: Message) {
    const sequence = ++openSequence.current;
    setOpenError(null);
    try {
      const root = message.parentMessageId
        ? await api<Message>(
            `/conversations/${id}/messages/${message.parentMessageId}`,
          )
        : message;
      if (sequence === openSequence.current) setThread(root);
    } catch (error) {
      if (sequence === openSequence.current)
        setOpenError(
          error instanceof Error ? error : new Error("Unable to open thread."),
        );
    }
  }
  const cache = useQueryClient();
  const { data: session } = authClient.useSession();
  const [resetKey, setResetKey] = useState(0);
  const retry = useRef<(ChatDraft & { clientId: string }) | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const parentQuery = useQuery({
    queryKey: ["chat", "message", id, parent?.id],
    enabled: !!parent,
    queryFn: () => api<Message>(`/conversations/${id}/messages/${parent!.id}`),
    refetchInterval: 5000,
  });
  const displayedParent = parentQuery.data ?? parent;
  const history = useInfiniteQuery({
    queryKey: ["chat", "messages", id, parent?.id ?? "main"],
    queryFn: ({ pageParam }) =>
      api<Page>(
        `/conversations/${id}/messages?${new URLSearchParams({ ...(pageParam ? { before: pageParam } : {}), ...(parent ? { thread: parent.id } : { timeline: "1" }) })}`,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) =>
      page.hasMore ? page.messages[0]?.id : undefined,
    refetchInterval: 5000,
  });
  const historyElement = useRef<HTMLDivElement>(null);
  const visibleMessageIds = [
    ...(focusedMessage ? [focusedMessage.id] : []),
    ...(parent ? [parent.id] : []),
    ...(history.data?.pages.flatMap((page) =>
      page.messages.map((message) => message.id),
    ) ?? []),
  ];
  useReadVisibleMessages(
    historyElement,
    `${history.isError}:${visibleMessageIds.join(",")}`,
  );
  const latest = history.data?.pages[0]?.messages.at(-1)?.id;
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [latest]);
  const send = useMutation({
    mutationFn: (message: ChatDraft & { clientId: string }) =>
      api(`/conversations/${id}/messages`, "POST", {
        ...message,
        parentMessageId: parent?.id ?? null,
      }),
    onSuccess: async () => {
      setResetKey((value) => value + 1);
      retry.current = null;
      await cache.invalidateQueries({ queryKey: ["chat", "messages", id] });
    },
  });
  function submit(draft: ChatDraft) {
    if (send.isPending) return;
    if (
      !retry.current ||
      JSON.stringify(retry.current.content) !== JSON.stringify(draft.content)
    )
      retry.current = { ...draft, clientId: crypto.randomUUID() };
    send.mutate(retry.current);
  }
  const loadedMessages =
    history.data?.pages
      .slice()
      .reverse()
      .flatMap((p) => p.messages) ?? [];
  const relevantFocus =
    focusedMessage && (!parent || focusedMessage.parentMessageId === parent.id)
      ? focusedMessage
      : undefined;
  const messages =
    relevantFocus &&
    !loadedMessages.some((message) => message.id === relevantFocus.id)
      ? [...loadedMessages, relevantFocus].sort(
          (a, b) =>
            a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
        )
      : loadedMessages;
  useEffect(() => {
    if (!focusedMessage) return;
    setHighlighted(focusedMessage.id);
    const timer = setTimeout(() => setHighlighted(null), 6000);
    return () => clearTimeout(timer);
  }, [focusedMessage?.id]);
  useEffect(() => {
    if (!focusedMessage || scrolledMessage.current === focusedMessage.id)
      return;
    const element = historyElement.current?.querySelector<HTMLElement>(
      `[data-message-id="${focusedMessage.id}"]`,
    );
    if (element) {
      element.scrollIntoView({ block: "center" });
      scrolledMessage.current = focusedMessage.id;
    }
  }, [focusedMessage?.id, messages.map((message) => message.id).join(",")]);
  if (history.isError)
    return (
      <div className="space-y-3">
        <ErrorText error={history.error} />
        <Button variant="outline" onClick={() => void history.refetch()}>
          Try again
        </Button>
      </div>
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {openError && (
        <div className="px-6 py-2">
          <ErrorText error={openError} />
        </div>
      )}
      <ChatHistory
        ref={historyElement}
        role="log"
        aria-label={parent ? "Thread replies" : "Message history"}
        aria-live="polite"
      >
        {parent && (
          <div className="space-y-1 pb-2">
            <ChatDaySeparator date={parent.createdAt} />
            <MessageRow
              message={displayedParent!}
              conversationId={id}
              own={displayedParent!.authorId === session?.user.id}
            />
          </div>
        )}
        {history.hasNextPage && (
          <Button
            variant="outline"
            disabled={history.isFetchingNextPage}
            onClick={() => void history.fetchNextPage()}
          >
            {history.isFetchingNextPage ? (
              <OrbitalLoader
                className="size-4"
                label="Loading older messages"
              />
            ) : (
              "Load older messages"
            )}
          </Button>
        )}
        {history.isPending && (
          <LoadingSkeleton variant="chat" label="Loading messages" />
        )}
        {!history.isPending && !latest && (
          <p className="type-body text-muted-foreground">
            {parent
              ? "No replies yet. Start the thread."
              : "No messages yet. Start the conversation."}
          </p>
        )}
        {messages.map((m, index) => (
          <Fragment key={m.id}>
            {startsMessageDay(
              m.createdAt,
              (index === 0 ? parent : messages[index - 1])?.createdAt,
            ) && <ChatDaySeparator date={m.createdAt} />}
            <MessageRow
              message={m}
              highlighted={m.id === highlighted}
              indented={!parent && !!m.parentMessageId}
              conversationId={id}
              own={m.authorId === session?.user.id}
              onReply={parent ? undefined : () => void openMessageThread(m)}
            />
          </Fragment>
        ))}
        <div ref={bottom} />
      </ChatHistory>
      <ChatComposer
        conversationId={id}
        reply={!!parent}
        pending={send.isPending}
        error={send.error}
        resetKey={resetKey}
        onSend={submit}
      />
      {!parent && (
        <Sheet
          open={!!thread}
          onOpenChange={(open) => {
            if (!open) {
              setThread(null);
              onThreadClose?.();
            }
          }}
        >
          <SheetContent
            initialFocus={() => document.getElementById("thread-reply-body")}
            className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
            overlayClassName="bg-transparent supports-backdrop-filter:backdrop-blur-none"
          >
            <SheetHeader>
              <SheetTitle>Thread</SheetTitle>
              <SheetDescription>Replies to this message.</SheetDescription>
            </SheetHeader>
            {thread && (
              <MessageThread
                key={thread.id}
                id={id}
                parent={thread}
                focusedMessage={focusedMessage}
              />
            )}
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}
function TeamSettings({
  id,
  onRemoved,
}: {
  id: string;
  onRemoved: () => void;
}) {
  const cache = useQueryClient();
  const { data: session } = authClient.useSession();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [adding, setAdding] = useState(false);
  const team = useQuery({
    queryKey: ["chat", "team", id],
    queryFn: () => api<Team>(`/teams/${id}`),
    refetchInterval: 5000,
  });
  const mutation = useMutation({
    mutationFn: ({
      path,
      method,
      body,
    }: {
      path: string;
      method: string;
      body?: unknown;
    }) => api(path, method, body),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ["chat"] });
    },
  });
  if (team.isPending) return <LoadingSkeleton rows={4} label="Loading Team" />;
  if (team.isError) return <ErrorText error={team.error} />;
  const data = team.data!,
    admin = data.role === "admin";
  function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    mutation.mutate({
      path: `/teams/${id}`,
      method: "PATCH",
      body: { name: form.get("name"), description: form.get("description") },
    });
  }
  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    mutation.mutate(
      {
        path: `/teams/${id}/members`,
        method: "POST",
        body: { email: String(new FormData(form).get("email")).trim() },
      },
      {
        onSuccess: () => {
          form.reset();
          setAdding(false);
        },
      },
    );
  }
  return (
    <div className="space-y-6">
      <ErrorText error={mutation.error} />
      {admin ? (
        <form key={data.name + data.description} onSubmit={update}>
          <fieldset disabled={mutation.isPending} className="space-y-3">
            <h3 className="type-title">Team settings</h3>
            <div className="space-y-2">
              <label htmlFor="edit-team-name" className="type-label">
                Team name
              </label>
              <Input
                id="edit-team-name"
                name="name"
                defaultValue={data.name}
                maxLength={80}
                required
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="edit-team-description" className="type-label">
                Description
              </label>
              <Textarea
                id="edit-team-description"
                name="description"
                defaultValue={data.description}
                maxLength={500}
              />
            </div>
            <Button type="submit">Save changes</Button>
          </fieldset>
        </form>
      ) : (
        <p className="type-body text-muted-foreground">
          {data.description || "No description."}
        </p>
      )}
      <TeamOrbPolicy teamId={id} admin={admin} />
      <section className="space-y-3">
        <h3 className="type-title">Members ({data.members.length})</h3>
        <p className="type-caption text-muted-foreground">
          Only admins can add members and manage roles. At least one admin must
          remain.
        </p>
        <ul className="space-y-2">
          {data.members.map((member) => (
            <li key={member.id} className="flex flex-col gap-3 py-3">
              <div className="flex w-full min-w-0 items-start gap-3">
                <ProfileAvatar name={member.name} image={member.image} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <p className="type-label min-w-0 break-words">
                      {member.name}
                      {member.id === session?.user.id ? " (you)" : ""}
                    </p>
                    <Badge
                      variant="outline"
                      className={
                        member.role === "admin"
                          ? "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800 dark:bg-violet-950 dark:text-violet-200"
                          : undefined
                      }
                    >
                      {member.role === "admin" ? "Admin" : "Member"}
                    </Badge>
                  </div>
                  <p className="type-caption break-all text-muted-foreground">
                    {member.email}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pl-11">
                {admin && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={mutation.isPending}
                      onClick={() =>
                        mutation.mutate({
                          path: `/teams/${id}/members/${member.id}`,
                          method: "PATCH",
                          body: {
                            role: member.role === "admin" ? "member" : "admin",
                          },
                        })
                      }
                    >
                      {member.role === "admin" ? "Make member" : "Make admin"}
                    </Button>
                    {member.id !== session?.user.id && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={mutation.isPending}
                        onClick={() =>
                          mutation.mutate({
                            path: `/teams/${id}/members/${member.id}`,
                            method: "DELETE",
                          })
                        }
                      >
                        Remove
                      </Button>
                    )}
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>
      {admin && (
        <>
          <Button
            variant="outline"
            onClick={() => {
              mutation.reset();
              setAdding(true);
            }}
          >
            Add member
          </Button>
          <Dialog
            open={adding}
            onOpenChange={(open) => {
              if (!mutation.isPending) setAdding(open);
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add Team member</DialogTitle>
                <DialogDescription>
                  Enter the email of a registered user.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={add}>
                <fieldset disabled={mutation.isPending} className="space-y-4">
                  <div className="space-y-2">
                    <label htmlFor="member-email" className="type-label">
                      Email
                    </label>
                    <UserSearch
                      id="member-email"
                      exclude={data.members.map((member) => member.id)}
                    />
                  </div>
                  <ErrorText error={mutation.error} />
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setAdding(false)}
                    >
                      Cancel
                    </Button>
                    <Button type="submit">
                      {mutation.isPending ? "Adding…" : "Add member"}
                    </Button>
                  </div>
                </fieldset>
              </form>
            </DialogContent>
          </Dialog>
        </>
      )}
      <div className="flex flex-wrap gap-2 pt-4">
        <Button
          variant="outline"
          disabled={mutation.isPending}
          onClick={() =>
            mutation.mutate(
              {
                path: `/teams/${id}/members/${session!.user.id}`,
                method: "DELETE",
              },
              { onSuccess: onRemoved },
            )
          }
        >
          Leave Team
        </Button>
        {admin && (
          <Button
            variant="destructive"
            disabled={mutation.isPending}
            onClick={() => setConfirmDelete(true)}
          >
            Delete Team
          </Button>
        )}
      </div>
      {confirmDelete && (
        <div className="space-y-3 rounded-lg border p-4" role="alert">
          <p className="type-body">
            Delete this Team and all its messages? This cannot be undone.
          </p>
          <div className="flex gap-2">
            <Button
              variant="destructive"
              disabled={mutation.isPending}
              onClick={() =>
                mutation.mutate(
                  { path: `/teams/${id}`, method: "DELETE" },
                  { onSuccess: onRemoved },
                )
              }
            >
              Confirm delete
            </Button>
            <Button variant="outline" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
