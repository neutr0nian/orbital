import { orbThread } from "./orb-threads";
import type { AgentMessage } from "./model";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ChatHeader, MessageFrame } from "./chat-primitives";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { openPullRequest } from "./engineering/actions";
import { ChatPane } from "./chat-pane";
import { CodeDiff } from "./engineering/code-diff";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ClipboardList,
  Code2,
  FileText,
  GitBranch,
  MessageSquare,
  Square,
  ThumbsUp,
  Copy,
  Star,
  Search,
  MoreHorizontal,
} from "lucide-react";
import { OrbAvatar, OrbIcon } from "@/components/orb-icon";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { OptionPicker } from "@/components/ui/option-picker";
import { DemoEditor } from "./editor";
import { useDemo } from "./store";
import { approveProposal } from "./proposals";
import { RunActivity } from "./engineering/activity";
import { useOrbRun } from "./engineering/use-orb-run";
import { diffStats } from "./engineering/diff";
import "./engineering/engineering.css";

const suggestions = [
  {
    icon: Code2,
    title: "Build with the code in context",
    prompt:
      "Inspect the repository and prepare a change to resume skipped onboarding.",
  },
  {
    icon: ClipboardList,
    title: "Turn an idea into a plan",
    prompt: "Plan the onboarding feature and draft a ticket from the brief.",
  },
  {
    icon: MessageSquare,
    title: "Connect the discussion to work",
    prompt: "Create a ticket from our onboarding Team discussion.",
  },
  {
    icon: CalendarDays,
    title: "Make time to work together",
    prompt: "Schedule an onboarding review with Launch crew.",
  },
];
export default function DemoOrb({
  sessionId,
  prompt,
  onConsume,
  onOpenTask,
  compact = false,
  engineering = false,
}: {
  sessionId: string;
  prompt?: string;
  onConsume: () => void;
  onOpenTask?: () => void;
  compact?: boolean;
  engineering?: boolean;
}) {
  const { data, setData } = useDemo();
  const session =
    data.sessions.find((item) => item.id === sessionId) ?? data.sessions[0];
  const [repositoryId, setRepositoryId] = useState(
    data.repositories[0]?.id ?? "",
  );
  const [thread, setThread] = useState<string>();
  const [membersOpen, setMembersOpen] = useState(false);
  const [changesOpen, setChangesOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [chatName, setChatName] = useState(session.name);
  const [starsOpen, setStarsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const toggleStar = (messageId: string) =>
    setData((current) => ({
      ...current,
      sessions: current.sessions.map((item) =>
        item.id === session.id
          ? {
              ...item,
              messages: item.messages.map((message) =>
                message.id === messageId
                  ? { ...message, starred: !message.starred }
                  : message,
              ),
            }
          : item,
      ),
    }));
  const [copied, setCopied] = useState<string>();
  const repository = data.repositories.find((item) => item.id === repositoryId);
  const { send, stop, running } = useOrbRun(session.id, repositoryId);
  const history = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ send, onConsume });
  callbacks.current = { send, onConsume };
  useEffect(() => {
    if (prompt) {
      callbacks.current.send(prompt);
      callbacks.current.onConsume();
    }
  }, [prompt]);
  useEffect(() => {
    history.current?.scrollTo({
      top: history.current.scrollHeight,
      behavior: "instant",
    });
  }, [session.messages.length]);
  const messages = session.messages.filter((message) => message.id !== "intro");
  const selectedThread = thread
    ? orbThread(session.messages, thread)
    : undefined;
  const task = data.engineeringTasks[0];
  const stats = diffStats(task?.files ?? []);
  const sourceNames = (proposal?: string) =>
    proposal === "pr"
      ? ["Onboarding brief", "ORB-2", "Project instructions"]
      : proposal === "event"
        ? ["Launch crew", "Your calendar"]
        : ["Onboarding brief", "Launch crew", "Sprint 04"];
  const decline = (messageId: string) =>
    setData((current) => ({
      ...current,
      sessions: current.sessions.map((item) => ({
        ...item,
        messages: item.messages.map((message) =>
          message.id === messageId
            ? {
                ...message,
                proposal: undefined,
                text: `${message.text}\n\nProposal declined. Nothing was changed.`,
              }
            : message,
        ),
      })),
    }));
  const renderMessage = (message: AgentMessage, inThread = false) => (
    <article
      key={message.id}
      tabIndex={inThread ? undefined : 0}
      aria-label={
        inThread
          ? undefined
          : `Open thread for ${message.author === "orb" ? "Orb" : data.people[0].name} message`
      }
      onClick={(event) => {
        if (inThread) return;
        if (
          !(event.target as Element).closest(
            "button, a, input, textarea, summary, details",
          )
        )
          setThread(message.parent ?? message.id);
      }}
      onKeyDown={(event) => {
        if (inThread) return;
        if (
          event.target === event.currentTarget &&
          (event.key === "Enter" || event.key === " ")
        ) {
          event.preventDefault();
          setThread(message.parent ?? message.id);
        }
      }}
      className={`demo-message-row orb-rich-message ${message.author === "you" ? "orb-rich-message-user" : ""} ${orbThread(session.messages, message.id).root !== message.id ? "demo-thread-reply" : ""}`}
    >
      <MessageFrame
        avatar={
          message.author === "orb" ? (
            <OrbAvatar />
          ) : (
            <ProfileAvatar {...data.people[0]} />
          )
        }
        name={message.author === "orb" ? "Orb" : data.people[0].name}
        metadata={
          <>
            {message.phase === "running" && (
              <span className="type-caption text-muted-foreground">
                Working
              </span>
            )}
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={message.starred ? "Unstar message" : "Star message"}
              onClick={() => toggleStar(message.id)}
            >
              <Star
                className={message.starred ? "fill-current text-amber-500" : ""}
              />
            </Button>
          </>
        }
      >
        {message.activity && (
          <RunActivity
            steps={message.activity}
            completed={message.completedSteps ?? message.activity.length}
            running={message.phase === "running"}
            stopped={message.phase === "stopped"}
          />
        )}
        {message.text && (
          <p className="demo-message-text whitespace-pre-wrap">
            {message.text}
          </p>
        )}
        {message.proposal && (
          <>
            <div className="mb-4 flex flex-wrap gap-2">
              {sourceNames(message.proposal).map((source) => (
                <span key={source} className="orb-source-chip">
                  <FileText className="size-3" />
                  {source}
                </span>
              ))}
            </div>
            <div className="orb-proposal-artifact">
              <header>
                <span className="orb-artifact-icon">
                  {message.proposal === "pr" ? (
                    <Code2 className="size-5" />
                  ) : message.proposal === "event" ? (
                    <CalendarDays className="size-5" />
                  ) : (
                    <ClipboardList className="size-5" />
                  )}
                </span>
                <div>
                  <p className="type-caption text-muted-foreground">
                    {message.proposal === "pr"
                      ? "Engineering task"
                      : message.proposal === "event"
                        ? "Proposed event"
                        : "Ticket draft"}
                  </p>
                  <h3 className="type-label mt-1">
                    {message.proposal === "pr"
                      ? "Keep onboarding within reach"
                      : message.proposal === "event"
                        ? "Onboarding review"
                        : "Keep skipped tasks available on Home"}
                  </h3>
                </div>
              </header>
              {message.proposal === "pr" ? (
                <>
                  <div className="orb-artifact-stats">
                    <span>{task?.files.length ?? 3} files changed</span>
                    <span className="diff-added-count">+{stats.added}</span>
                    <span className="diff-removed-count">−{stats.removed}</span>
                    <span className="inline-flex items-center gap-1">
                      <Check className="size-3" />3 example checks
                    </span>
                  </div>
                  <footer>
                    <span className="type-caption text-muted-foreground">
                      Review the diff before creating a PR.
                    </span>
                    <Button
                      size="sm"
                      onClick={() =>
                        engineering ? setChangesOpen(true) : onOpenTask?.()
                      }
                      disabled={!onOpenTask}
                    >
                      View changes
                      <ArrowUpRight />
                    </Button>
                  </footer>
                </>
              ) : (
                <>
                  <dl className="orb-proposal-details">
                    <dt>{message.proposal === "event" ? "When" : "Sprint"}</dt>
                    <dd>
                      {message.proposal === "event"
                        ? "Today · 14:00"
                        : "Sprint 04 · First impressions"}
                    </dd>
                    <dt>Team</dt>
                    <dd>Launch crew</dd>
                    <dt>
                      {message.proposal === "event" ? "People" : "Acceptance"}
                    </dt>
                    <dd>
                      {message.proposal === "event"
                        ? "Maya, Alex and Sam"
                        : "Save progress · Resume on Home · Preserve completed tasks"}
                    </dd>
                  </dl>
                  <footer>
                    <span className="type-caption text-muted-foreground">
                      {message.approved
                        ? "Added to the demo"
                        : "Waiting for your approval"}
                    </span>
                    {message.approved ? (
                      <Badge variant="outline">
                        <Check className="mr-1 size-3" />
                        Approved
                      </Badge>
                    ) : (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => decline(message.id)}
                        >
                          Decline
                        </Button>
                        <Button
                          size="sm"
                          onClick={() =>
                            setData((current) =>
                              approveProposal(current, session.id, message.id),
                            )
                          }
                        >
                          Approve
                          <Check />
                        </Button>
                      </div>
                    )}
                  </footer>
                </>
              )}
            </div>
          </>
        )}
        {message.author === "orb" && message.phase !== "running" && (
          <div className="mt-1 flex gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={
                copied === message.id ? "Copied response" : "Copy response"
              }
              title={copied === message.id ? "Copied" : "Copy response"}
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(message.text)
                  .then(() => setCopied(message.id))
                  .catch(() => setCopied(undefined));
              }}
            >
              {copied === message.id ? (
                <Check className="size-3.5" />
              ) : (
                <Copy className="size-3.5" />
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Helpful response"
              title="Helpful"
              aria-pressed={copied === `helpful-${message.id}`}
              onClick={() => setCopied(`helpful-${message.id}`)}
            >
              <ThumbsUp
                className={`size-3.5 ${copied === `helpful-${message.id}` ? "fill-current" : ""}`}
              />
            </Button>
          </div>
        )}
        {!inThread &&
          message.author === "you" &&
          orbThread(session.messages, message.id).messages.length > 1 && (
            <button
              className="type-caption mt-2 text-muted-foreground hover:text-foreground"
              onClick={() => setThread(message.id)}
            >
              {orbThread(session.messages, message.id).messages.length - 1}{" "}
              {orbThread(session.messages, message.id).messages.length === 2
                ? "reply"
                : "replies"}
            </button>
          )}
      </MessageFrame>
    </article>
  );
  return (
    <section
      className={`orb-conversation ${compact ? "orb-conversation-compact" : ""}`}
    >
      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename chat</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!chatName.trim()) return;
              setData((current) => ({
                ...current,
                sessions: current.sessions.map((item) =>
                  item.id === session.id
                    ? { ...item, name: chatName.trim() }
                    : item,
                ),
              }));
              setRenameOpen(false);
            }}
          >
            <Input
              aria-label="Chat name"
              value={chatName}
              onChange={(event) => setChatName(event.target.value)}
            />
            <Button type="submit" disabled={!chatName.trim()}>
              Save
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      {!compact && (
        <ChatHeader
          avatar={<OrbAvatar />}
          title={engineering ? "Keep onboarding within reach" : "Orb"}
          actions={
            <>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Search this conversation"
                onClick={() => {
                  setSearchOpen(!searchOpen);
                  setSearchTerm("");
                }}
              >
                <Search />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Starred messages"
                onClick={() => setStarsOpen(!starsOpen)}
              >
                <Star />
              </Button>
              {!engineering && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Chat options"
                  onClick={() => {
                    setChatName(session.name);
                    setRenameOpen(true);
                  }}
                >
                  <MoreHorizontal />
                </Button>
              )}
              {engineering && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Chat members"
                  onClick={() => setMembersOpen(!membersOpen)}
                >
                  <MoreHorizontal />
                </Button>
              )}
              {engineering ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setChangesOpen(!changesOpen)}
                >
                  {changesOpen ? "Hide changes" : "View changes"}
                </Button>
              ) : null}
            </>
          }
        />
      )}
      {searchOpen && (
        <form
          className="flex gap-2 border-b px-5 py-2"
          onSubmit={(event) => {
            event.preventDefault();
            setSearchTerm(searchQuery);
          }}
        >
          <Input
            aria-label="Search Orb conversation"
            placeholder="Search this conversation"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
          <Button variant="outline" type="submit">
            Search
          </Button>
        </form>
      )}
      <div className="demo-chat-body">
        <div className="demo-chat-primary">
          <div
            className="orb-conversation-history"
            ref={history}
            role="log"
            aria-label="Orb conversation"
          >
            <div className="orb-conversation-width">
              {messages.length === 0 && (
                <section className="orb-welcome">
                  <span className="orb-welcome-symbol">
                    <OrbIcon className="size-8" />
                  </span>
                  <h2>What shall we move forward?</h2>
                  <p className="mt-3 text-muted-foreground">
                    Bring an idea, a question, or a piece of work.
                    <br />
                    I’ll help connect the dots.
                  </p>
                  <div className="orb-suggestions">
                    {suggestions.map((item) => (
                      <button
                        key={item.title}
                        onClick={() => send(item.prompt)}
                        disabled={running}
                      >
                        <item.icon className="mb-3 size-4 text-muted-foreground" />
                        <span className="type-label block">{item.title}</span>
                        <ArrowUpRight className="size-3 shrink-0 text-muted-foreground" />
                      </button>
                    ))}
                  </div>
                  {repository && (
                    <p className="type-caption mt-5 flex items-center justify-center gap-2 text-muted-foreground">
                      <GitBranch className="size-3" />
                      {repository.name} · {repository.branch}
                    </p>
                  )}
                </section>
              )}
              {messages
                .filter(
                  (message) =>
                    !message.parent &&
                    (!searchTerm ||
                      message.text
                        .toLowerCase()
                        .includes(searchTerm.toLowerCase())),
                )
                .map((message) => renderMessage(message))}
            </div>
          </div>
          <div className="orb-compose-area">
            <div className="orb-conversation-width">
              {running && (
                <div className="mb-2 flex justify-end">
                  <Button size="sm" variant="outline" onClick={stop}>
                    <Square className="size-3" />
                    Stop generating
                  </Button>
                </div>
              )}
              <div className="orb-composer-context">
                <span className="type-caption text-muted-foreground">
                  Context
                </span>
                <span className="orb-source-chip">
                  <FileText className="size-3" />
                  Current workspace
                </span>
                {data.repositories.length > 0 && (
                  <OptionPicker
                    label="Orb repository context"
                    className="h-7 w-full min-w-0 border-0 bg-transparent text-xs shadow-none"
                    value={repositoryId}
                    onChange={setRepositoryId}
                    options={data.repositories.map((item) => ({
                      value: item.id,
                      label: item.name,
                    }))}
                  />
                )}
              </div>
              <DemoEditor
                key={session.id}
                label="Message Orb"
                disabled={running}
                onSend={(_html, text) => {
                  if (
                    /create.*(pr|pull request)|open.*pull request/i.test(
                      text,
                    ) &&
                    task
                  ) {
                    setData((current) => {
                      const next = openPullRequest(current, task);
                      return {
                        ...next,
                        sessions: next.sessions.map((item) =>
                          item.id === session.id
                            ? {
                                ...item,
                                messages: [
                                  ...item.messages,
                                  {
                                    id: crypto.randomUUID(),
                                    author: "you",
                                    text,
                                  },
                                  {
                                    id: crypto.randomUUID(),
                                    author: "orb",
                                    text: next.pullRequests.some(
                                      (pr) => pr.taskId === task.id,
                                    )
                                      ? "The demo pull request is ready in Pull requests. Review the files before approving and merging."
                                      : "I can’t create a PR with the current repository access. Check the connection and permissions in Settings.",
                                  },
                                ],
                              }
                            : item,
                        ),
                      };
                    });
                  } else send(text);
                }}
              />
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="type-caption text-muted-foreground">
                  Scripted prototype · no model requests
                </span>
              </div>
            </div>
          </div>
        </div>
        {starsOpen && (
          <ChatPane
            title="Starred messages"
            onClose={() => setStarsOpen(false)}
          >
            <div className="space-y-2 p-3">
              {!messages.some((message) => message.starred) && (
                <p className="type-body text-muted-foreground">
                  Star a message to find it here.
                </p>
              )}
              {messages
                .filter((message) => message.starred)
                .map((message) => (
                  <button
                    key={message.id}
                    className="w-full rounded-lg p-3 text-left hover:bg-accent/40"
                    onClick={() => {
                      setStarsOpen(false);
                      setThread(message.parent ?? message.id);
                    }}
                  >
                    <strong className="type-label">
                      {message.author === "orb" ? "Orb" : data.people[0].name}
                    </strong>
                    <p className="type-body mt-1 whitespace-pre-wrap">
                      {message.text}
                    </p>
                  </button>
                ))}
            </div>
          </ChatPane>
        )}
        {(changesOpen || thread || membersOpen) && (
          <ChatPane
            title={thread ? "Thread" : membersOpen ? "Chat members" : "Changes"}
            onClose={() => {
              setChangesOpen(false);
              setThread(undefined);
              setMembersOpen(false);
            }}
          >
            {thread ? (
              <>
                <div className="flex-1 overflow-y-auto p-4">
                  {selectedThread?.messages.map((message) =>
                    renderMessage(message, true),
                  )}
                </div>
                <div className="p-3">
                  <DemoEditor
                    label="Reply to Orb in thread"
                    disabled={running}
                    onSend={(_html, text) =>
                      send(text, selectedThread?.root ?? thread)
                    }
                  />
                </div>
              </>
            ) : membersOpen ? (
              <div className="space-y-3 p-4">
                {data.people.map((person) => (
                  <label key={person.id} className="flex items-center gap-2">
                    <Checkbox
                      checked={(session.members ?? ["maya"]).includes(
                        person.id,
                      )}
                      onCheckedChange={(checked) =>
                        setData((current) => ({
                          ...current,
                          sessions: current.sessions.map((item) =>
                            item.id === session.id
                              ? {
                                  ...item,
                                  members: checked
                                    ? [...(item.members ?? ["maya"]), person.id]
                                    : (item.members ?? ["maya"]).filter(
                                        (id) => id !== person.id,
                                      ),
                                }
                              : item,
                          ),
                        }))
                      }
                    />
                    <ProfileAvatar {...person} size="sm" />
                    {person.name}
                  </label>
                ))}
              </div>
            ) : (
              <CodeDiff files={task?.files ?? []} />
            )}
          </ChatPane>
        )}
      </div>
    </section>
  );
}
