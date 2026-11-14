import { OrbitalLoader } from "@/components/loading";
import { OrbIcon } from "@/components/orb-icon";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSidebar } from "@/components/ui/sidebar";
import { useAssistantEntry } from "@/features/agent/assistant-entry";
import { useCalls } from "@/features/calls/calls-provider";
import { api, type Conversation, type Message } from "@/features/chat/api";
import { pagesApi, type Page } from "@/features/pages/api";
import { sprintApi } from "@/features/sprints/api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import {
  BookOpen,
  FileText,
  House,
  LayoutGrid,
  MessageSquare,
  Rocket,
  Search,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";

type Person = { id: string; name: string; email: string; image: string | null };
const destinations = [
  { name: "Home", to: "/", icon: House },
  { name: "Chats", to: "/chat", icon: MessageSquare },
  { name: "Pages", to: "/pages", icon: BookOpen },
  { name: "Board", to: "/sprints/board", icon: LayoutGrid },
  { name: "Sprints", to: "/sprints", icon: Rocket },
  { name: "Tickets", to: "/sprints/tickets", icon: FileText },
  { name: "Fix versions", to: "/sprints/versions", icon: Rocket },
] as const;
export function GlobalSearch({ compact = false }: { compact?: boolean }) {
  const assistant = useAssistantEntry();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const routeSearch = useSearch({ strict: false });
  const calls = useCalls();
  const [scope, setScope] = useState<"all" | "chat">("all");
  const [messageTerm, setMessageTerm] = useState("");
  const conversationId = routeSearch.conversation;
  useEffect(() => {
    setScope("all");
    setMessageTerm("");
  }, [conversationId]);
  const cache = useQueryClient();
  const { setOpenMobile } = useSidebar();
  const normalized = input.trim().toLowerCase();
  useEffect(() => {
    const timer = setTimeout(() => setQuery(normalized), 200);
    return () => clearTimeout(timer);
  }, [normalized]);
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k" &&
        !event.isComposing
      ) {
        event.preventDefault();
        setInput("");
        setQuery("");
        setOpen((value) => !value);
      }
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);
  function close() {
    setOpen(false);
    setOpenMobile(false);
  }
  const people = useQuery({
    queryKey: ["chat", "users", query],
    queryFn: ({ signal }) =>
      api<Person[]>(
        `/users?q=${encodeURIComponent(query)}`,
        "GET",
        undefined,
        signal,
      ),
    enabled: open && scope === "all" && !!query,
    staleTime: 30000,
    retry: 1,
  });
  const pages = useQuery({
    queryKey: ["pages", "list"],
    queryFn: () => pagesApi<Page[]>(),
    enabled: open && scope === "all",
  });
  const conversations = useQuery({
    queryKey: ["chat", "conversations"],
    queryFn: () => api<Conversation[]>("/conversations"),
    enabled: open && scope === "all",
  });
  const tickets = useQuery({
    queryKey: ["sprints", "search", query],
    queryFn: ({ signal }) =>
      sprintApi<
        Array<{
          id: string;
          number: number;
          title: string;
          teamId: string;
          teamName: string;
        }>
      >(`/search?q=${encodeURIComponent(query)}`, "GET", undefined, signal),
    enabled: open && scope === "all" && query.length >= 2,
    staleTime: 30000,
  });
  const messages = useQuery({
    queryKey: ["chat", "global-find", conversationId, messageTerm],
    queryFn: ({ signal }) =>
      api<{ messages: Message[]; nextCursor: string | null }>(
        `/conversations/${conversationId}/find?q=${encodeURIComponent(messageTerm)}`,
        "GET",
        undefined,
        signal,
      ),
    enabled:
      open && scope === "chat" && !!conversationId && messageTerm.length >= 2,
  });
  const direct = useMutation({
    mutationFn: (email: string) =>
      api<{ id: string }>("/direct", "POST", { email }),
    onSuccess: async ({ id }) => {
      await cache.invalidateQueries({ queryKey: ["chat", "conversations"] });
      close();
      await navigate({ to: "/chat", search: { conversation: id } });
    },
  });
  function changeOpen(value: boolean) {
    setOpen(value);
    if (value) {
      setInput("");
      setQuery("");
      direct.reset();
      setMessageTerm("");
    }
  }
  const matches = (text: string) =>
    scope === "all" && text.toLowerCase().includes(normalized);
  const pageResults = normalized
    ? (pages.data ?? []).filter((page) => matches(page.title)).slice(0, 10)
    : [];
  const chatResults = normalized
    ? (conversations.data ?? [])
        .filter((chat) => matches(`${chat.name} ${chat.email ?? ""}`))
        .slice(0, 10)
    : [];
  const personResults =
    scope === "all" && query === normalized && normalized
      ? (people.data ?? [])
      : [];
  const ticketResults =
    scope === "all" && query === normalized ? (tickets.data ?? []) : [];
  const callResults = normalized
    ? (calls.list.data?.items ?? [])
        .filter((c) => matches(c.title))
        .slice(0, 10)
    : [];
  const searching =
    scope === "chat"
      ? messages.isFetching
      : normalized &&
        (query !== normalized ||
          people.isFetching ||
          pages.isFetching ||
          conversations.isFetching ||
          tickets.isFetching);
  return (
    <>
      <div className="min-w-0">
        <Button
          variant={compact ? "ghost" : "outline"}
          size={compact ? "icon-sm" : "default"}
          className={
            compact
              ? "shrink-0 text-muted-foreground"
              : "h-9 w-full min-w-0 justify-start gap-2 bg-muted/20 text-muted-foreground hover:bg-accent/40"
          }
          title="Search or ask Orb (⌘K / Ctrl K)"
          aria-label="Search or ask Orb"
          onClick={() => changeOpen(true)}
          aria-keyshortcuts="Meta+K Control+K"
        >
          {compact ? (
            <Search className="size-4" />
          ) : (
            <OrbIcon className="size-4 shrink-0" />
          )}
          {!compact && (
            <>
              <span className="truncate">
                <span className="sm:hidden">Search or ask Orb</span>
                <span className="hidden sm:inline">
                  Search anything or ask Orb
                </span>
              </span>
              <kbd className="type-caption ml-auto hidden shrink-0 px-1 sm:inline">
                {navigator.platform.toLowerCase().includes("mac")
                  ? "⌘K"
                  : "Ctrl K"}
              </kbd>
            </>
          )}
        </Button>
      </div>
      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent
          className="top-[10dvh] flex h-[min(36rem,80dvh)] translate-y-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-xl"
          showCloseButton={false}
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Search or ask Orb</DialogTitle>
            <DialogDescription>
              Find people, Pages, tickets, calls, chats and Teams, or navigate
              to a space, or ask Orb to help plan, write and take action. Use
              arrow keys and Enter to open a result.
            </DialogDescription>
          </DialogHeader>
          <div
            className="flex h-12 shrink-0 items-center gap-1 border-b px-3"
            aria-label="Search scope"
          >
            <Button
              size="sm"
              variant={scope === "all" ? "secondary" : "ghost"}
              aria-pressed={scope === "all"}
              onClick={() => setScope("all")}
            >
              Everywhere
            </Button>
            {conversationId && (
              <Button
                size="sm"
                variant={scope === "chat" ? "secondary" : "ghost"}
                aria-pressed={scope === "chat"}
                onClick={() => {
                  setScope("chat");
                  setMessageTerm("");
                }}
              >
                This chat
              </Button>
            )}
          </div>
          <Command
            shouldFilter={false}
            className="h-auto min-h-0 flex-1 rounded-none p-2 [&_[data-slot=command-input-wrapper]]:shrink-0"
          >
            <CommandInput
              autoFocus
              value={input}
              onValueChange={(value) => {
                setInput(value);
                setMessageTerm("");
              }}
              onKeyDown={(event) => {
                if (
                  scope === "chat" &&
                  event.key === "Enter" &&
                  !event.nativeEvent.isComposing &&
                  messageTerm !== normalized
                ) {
                  event.preventDefault();
                  event.stopPropagation();
                  setMessageTerm(normalized.length >= 2 ? normalized : "");
                }
              }}
              placeholder={
                scope === "chat"
                  ? "Search this chat · Enter"
                  : "Search anything or ask Orb…"
              }
              aria-label="Search or ask Orb"
              maxLength={254}
            />
            <CommandList
              aria-busy={!!searching}
              className="min-h-0 max-h-none flex-1 [scrollbar-gutter:stable]"
            >
              {scope === "all" && (
                <CommandGroup heading="Orb">
                  <CommandItem
                    value="ask-orbital"
                    onSelect={() => {
                      close();
                      assistant.open(input.trim());
                    }}
                  >
                    <OrbIcon />
                    <span className="min-w-0">
                      <span className="block truncate">
                        {input.trim()
                          ? `Ask Orb: ${input.trim()}`
                          : "Ask Orb anything"}
                      </span>
                      {!input.trim() && (
                        <span className="type-caption text-muted-foreground">
                          Plan work, write, or take action with your assistant
                        </span>
                      )}
                    </span>
                  </CommandItem>
                </CommandGroup>
              )}
              <CommandEmpty>
                {searching
                  ? "Searching…"
                  : scope === "chat" && messageTerm.length < 2
                    ? "Type at least 2 characters and press Enter."
                    : "No results found."}
              </CommandEmpty>
              {scope === "chat" &&
                !!messageTerm &&
                !!messages.data?.messages.length && (
                  <CommandGroup heading="Messages in this chat">
                    {messages.data.messages.map((message) => (
                      <CommandItem
                        key={message.id}
                        value={`message-${message.id}`}
                        onSelect={() => {
                          close();
                          void navigate({
                            to: "/chat",
                            search: {
                              conversation: conversationId,
                              message: message.id,
                            },
                          });
                        }}
                      >
                        <MessageSquare />
                        <span className="min-w-0">
                          <span className="type-label block">
                            {message.authorName}
                          </span>
                          <span className="type-caption block truncate text-muted-foreground">
                            {message.body}
                          </span>
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}
              {!!ticketResults.length && (
                <CommandGroup heading="Tickets">
                  {ticketResults.map((ticket) => (
                    <CommandItem
                      key={ticket.id}
                      value={`ticket-${ticket.id}`}
                      onSelect={() => {
                        close();
                        void navigate({
                          to: "/sprints/tickets",
                          search: {
                            team: ticket.teamId,
                            q: `ORB-${ticket.number}`,
                          },
                        });
                      }}
                    >
                      <FileText />
                      <span className="min-w-0">
                        <span className="block truncate">
                          ORB-{ticket.number} · {ticket.title}
                        </span>
                        <span className="type-caption text-muted-foreground">
                          {ticket.teamName}
                        </span>
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {!!callResults.length && (
                <CommandGroup heading="Calls">
                  {callResults.map((call) => (
                    <CommandItem
                      key={call.id}
                      value={`call-${call.id}`}
                      onSelect={() => {
                        close();
                        void navigate({
                          to: "/calls",
                          search: { call: call.id },
                        });
                      }}
                    >
                      <MessageSquare />
                      <span className="truncate">{call.title}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {!!personResults.length && (
                <CommandGroup heading="People">
                  {personResults.map((person) => (
                    <CommandItem
                      key={person.id}
                      value={`person-${person.id}`}
                      disabled={direct.isPending}
                      onSelect={() => direct.mutate(person.email)}
                    >
                      <ProfileAvatar name={person.name} image={person.image} />
                      <span className="min-w-0">
                        <span className="type-label block truncate">
                          {person.name}
                        </span>
                        <span className="type-caption block truncate text-muted-foreground">
                          {person.email}
                        </span>
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {!!pageResults.length && (
                <CommandGroup heading="Pages">
                  {pageResults.map((page) => (
                    <CommandItem
                      key={page.id}
                      value={`page-${page.id}`}
                      onSelect={() => {
                        close();
                        void navigate({
                          to: "/pages/$pageId",
                          params: { pageId: page.id },
                        });
                      }}
                    >
                      <FileText />
                      <span className="truncate">{page.title}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {(["direct", "team"] as const).map((kind) => {
                const results = chatResults.filter(
                  (chat) => chat.kind === kind,
                );
                return results.length ? (
                  <CommandGroup
                    key={kind}
                    heading={kind === "team" ? "Teams" : "Chats"}
                  >
                    {results.map((chat) => (
                      <CommandItem
                        key={chat.id}
                        value={`chat-${chat.id}`}
                        onSelect={() => {
                          close();
                          void navigate({
                            to: "/chat",
                            search: { conversation: chat.id },
                          });
                        }}
                      >
                        {kind === "team" ? <Users /> : <MessageSquare />}
                        <span className="truncate">{chat.name}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                ) : null;
              })}
              {destinations.some((item) => matches(item.name)) && (
                <CommandGroup heading="Go to">
                  {destinations
                    .filter((item) => matches(item.name))
                    .map((item) => (
                      <CommandItem
                        key={item.to}
                        value={item.to}
                        onSelect={() => {
                          close();
                          void navigate({ to: item.to });
                        }}
                      >
                        <item.icon />
                        {item.name}
                      </CommandItem>
                    ))}
                </CommandGroup>
              )}
            </CommandList>
            <div
              className="flex h-12 shrink-0 items-center gap-2 border-t px-2"
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              <span className="flex size-4 shrink-0 items-center justify-center">
                {searching && (
                  <OrbitalLoader className="size-4" label="Searching" />
                )}
              </span>
              <span className="type-caption min-w-0 flex-1 truncate text-muted-foreground">
                {direct.error
                  ? direct.error.message
                  : (
                        scope === "chat"
                          ? messages.isError
                          : people.isError ||
                            pages.isError ||
                            conversations.isError ||
                            tickets.isError
                      )
                    ? "Some results couldn’t load."
                    : searching
                      ? "Searching…"
                      : scope === "chat"
                        ? "Press Enter to search this chat."
                        : "Find something, or ask Orb to help."}
              </span>
              {direct.error ||
              (scope === "chat"
                ? messages.isError
                : people.isError ||
                  pages.isError ||
                  conversations.isError ||
                  tickets.isError) ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    if (direct.error) direct.reset();
                    if (scope === "chat") {
                      if (messageTerm.length >= 2) void messages.refetch();
                    } else {
                      if (query) void people.refetch();
                      void pages.refetch();
                      void conversations.refetch();
                      if (query.length >= 2) void tickets.refetch();
                    }
                  }}
                >
                  Retry
                </Button>
              ) : (
                <kbd className="type-caption shrink-0 text-muted-foreground">
                  esc
                </kbd>
              )}
            </div>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}
