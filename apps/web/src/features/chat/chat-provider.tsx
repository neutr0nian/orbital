import { SidebarHierarchy } from "@/components/layout/sidebar-hierarchy";
import { LoadingSkeleton, OrbitalLoader } from "@/components/loading";
import { ProfileAvatar } from "@/components/profile-avatar";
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
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Textarea } from "@/components/ui/textarea";
import { useRealtimeSignal } from "@/hooks/use-realtime-signal";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Link,
  useNavigate,
  useRouterState,
  useSearch,
} from "@tanstack/react-router";
import { Plus, Star } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { api, type Conversation } from "./api";
import { usePresence } from "./use-presence";
import { UserSearch } from "./user-search";
function useChatState() {
  usePresence();
  const cache = useQueryClient();

  const list = useQuery({
    queryKey: ["chat", "conversations"],
    queryFn: () => api<Conversation[]>("/conversations"),
    refetchInterval: 5000,
  });
  const connected = useRealtimeSignal(
    "/chat/events",
    {
      onConnected: () => {
        void cache.invalidateQueries({ queryKey: ["chat"] });
      },
      onSignal: (type) => {
        if (type === "chat:changed")
          void cache.invalidateQueries({ queryKey: ["chat"] });
      },
    },
    10_000,
  );
  const [kind, setKind] = useState<"direct" | "team" | null>(null);
  return { list, connected, kind, setKind };
}
const ChatContext = createContext<ReturnType<typeof useChatState> | null>(null);
export function useChat() {
  const value = useContext(ChatContext);
  if (!value) throw new Error("ChatProvider is required");
  return value;
}
export function ChatProvider({ children }: { children: ReactNode }) {
  const value = useChatState();
  return (
    <ChatContext.Provider value={value}>
      {children}
      <CreationDialog />
    </ChatContext.Provider>
  );
}
export function ConversationsSidebar() {
  return (
    <>
      <ConversationGroup kind="favorites" label="Favorites" />
      <ConversationGroup kind="team" label="Teams" />
      <ConversationGroup kind="direct" label="Chats" />
    </>
  );
}
function ConversationGroup({
  kind,
  label,
}: {
  kind: "team" | "direct" | "favorites";
  label: string;
}) {
  const { list, setKind } = useChat();
  const search = useSearch({ strict: false });
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const { setOpenMobile } = useSidebar();
  const [open, setOpen] = useState(true);
  const cache = useQueryClient();
  const favorite = useMutation({
    mutationFn: (conversation: Conversation) =>
      api(
        `/conversations/${conversation.id}/favorite`,
        conversation.favorite ? "DELETE" : "POST",
      ),
    onSuccess: () => cache.invalidateQueries({ queryKey: ["chat"] }),
  });
  const matches = (c: Conversation) =>
    kind === "favorites" ? !!c.favorite : c.kind === kind && !c.favorite;
  function begin(value: "direct" | "team") {
    setOpenMobile(false);
    setKind(value);
  }
  return (
    <>
      <SidebarHierarchy
        label={label}
        open={open}
        onOpenChange={setOpen}
        action={
          kind !== "favorites" ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={kind === "team" ? "Create Team" : "New chat"}
              onClick={() => begin(kind)}
            >
              <Plus />
            </Button>
          ) : undefined
        }
      >
        {favorite.isError && (
          <p role="alert" className="type-caption px-2 text-destructive">
            Unable to update favorite. Try again.
          </p>
        )}
        <SidebarMenu>
          {list.isPending && (
            <li>
              <LoadingSkeleton rows={2} label="Loading conversations" />
            </li>
          )}
          {list.isError && (
            <li className="space-y-2 px-2 py-2">
              <p className="type-caption text-destructive">
                Unable to load conversations.
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void list.refetch()}
              >
                Retry
              </Button>
            </li>
          )}
          {!list.isPending && !list.isError && !list.data?.some(matches) && (
            <li className="type-caption pl-12 pr-2 py-2 font-normal text-muted-foreground">
              {kind === "favorites"
                ? "No favorites yet."
                : kind === "team"
                  ? "No Teams yet."
                  : "No chats yet."}
            </li>
          )}
          {list.data?.filter(matches).map((c) => {
            return (
              <SidebarMenuItem key={c.id}>
                <SidebarMenuButton
                  className="pl-6 pr-8 font-normal text-sidebar-foreground data-active:font-medium"
                  isActive={
                    pathname === "/chat" && search.conversation === c.id
                  }
                  render={<Link to="/chat" search={{ conversation: c.id }} />}
                  onClick={() => setOpenMobile(false)}
                  title={`${c.name} · ${c.kind === "team" ? "Team" : "Chat"}${c.unreadCount ? ` · ${c.unreadCount} unread` : ""}`}
                >
                  {c.kind !== "team" && (
                    <ProfileAvatar name={c.name} image={c.image} size="sm" />
                  )}
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  {c.unreadCount > 0 && (
                    <>
                      <span
                        aria-hidden="true"
                        className="type-caption flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-notification px-1 text-white tabular-nums"
                      >
                        {c.unreadCount > 99 ? "99+" : c.unreadCount}
                      </span>
                      <span className="sr-only">
                        {c.unreadCount} unread{" "}
                        {c.unreadCount === 1 ? "message" : "messages"}
                      </span>
                    </>
                  )}
                  <span className="sr-only">
                    {c.kind === "team" ? "Team" : "Chat"}
                  </span>
                </SidebarMenuButton>
                <SidebarMenuAction
                  showOnHover={!c.favorite}
                  aria-label={
                    c.favorite
                      ? `Remove ${c.name} from favorites`
                      : `Favorite ${c.name}`
                  }
                  aria-pressed={!!c.favorite}
                  disabled={favorite.isPending}
                  onClick={() => favorite.mutate(c)}
                >
                  <Star className={c.favorite ? "fill-current" : ""} />
                </SidebarMenuAction>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarHierarchy>
    </>
  );
}

function CreationDialog() {
  const { kind, setKind } = useChat();
  const cache = useQueryClient();
  const navigate = useNavigate();
  const create = useMutation({
    mutationFn: (body: unknown) =>
      api<{ id: string }>(
        kind === "direct" ? "/direct" : "/teams",
        "POST",
        body,
      ),
    onSuccess: async (data) => {
      await cache.invalidateQueries({ queryKey: ["chat"] });
      setKind(null);
      await navigate({ to: "/chat", search: { conversation: data.id } });
    },
  });
  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    create.mutate(
      kind === "direct"
        ? { email: String(data.get("email")).trim() }
        : {
            name: String(data.get("name")).trim(),
            description: String(data.get("description") ?? "").trim(),
          },
    );
  }

  useEffect(() => {
    create.reset();
  }, [kind]);
  return (
    <Dialog
      open={kind !== null}
      onOpenChange={(value) => {
        if (!value && !create.isPending) setKind(null);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {kind === "direct" ? "New chat" : "Create a Team"}
          </DialogTitle>
          <DialogDescription>
            {kind === "direct"
              ? "Find a teammate by their email address."
              : "You’ll be the first admin. You can add members after creating the Team."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={start}>
          <fieldset disabled={create.isPending} className="space-y-4">
            {kind === "direct" ? (
              <div className="space-y-2">
                <label htmlFor="chat-email" className="type-label">
                  Email
                </label>
                <UserSearch id="chat-email" />
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <label htmlFor="team-name" className="type-label">
                    Team name
                  </label>
                  <Input id="team-name" name="name" required maxLength={80} />
                </div>
                <div className="space-y-2">
                  <label htmlFor="team-description" className="type-label">
                    Description (optional)
                  </label>
                  <Textarea
                    id="team-description"
                    name="description"
                    maxLength={500}
                  />
                </div>
              </>
            )}
            {create.error && (
              <p role="alert" className="type-body text-destructive">
                {create.error.message}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setKind(null)}
              >
                Cancel
              </Button>
              <Button type="submit">
                {create.isPending && (
                  <OrbitalLoader
                    className="size-4"
                    label="Creating conversation"
                  />
                )}
                {create.isPending
                  ? "Creating…"
                  : kind === "direct"
                    ? "Start chat"
                    : "Create Team"}
              </Button>
            </div>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}
