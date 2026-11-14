import { SidebarToggleButton } from "@/components/ui/sidebar-toggle-button";
import { KeyboardShortcutsDialog } from "@/components/layout/keyboard-shortcuts-dialog";
import { ConversationSidebarAvatar } from "@/features/chat/conversation-sidebar-avatar";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { useConfirmation } from "./confirmation";
import { LoadingSkeleton } from "@/components/loading";
import { SidePanel } from "@/components/layout/side-panel";
import { spaces } from "@/components/layout/app-spaces";
import {
  SpaceRailItem,
  spaceRailClassName,
} from "@/components/layout/space-rail-item";
import { OrbIcon } from "@/components/orb-icon";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useTheme } from "@/lib/theme";
import {
  ArrowLeft,
  Plus,
  Settings,
  Star,
  House,
  UserRound,
  GitBranch,
  Phone,
  History,
  Search,
  Keyboard,
} from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
const DemoCalls = lazy(() => import("./calls"));
const DemoChat = lazy(() => import("./chat"));
import { id } from "./model";
const DemoOrb = lazy(() => import("./orb"));
const EngineeringWorkspace = lazy(() => import("./engineering/workspace"));
const PullRequests = lazy(() => import("./engineering/pull-requests"));
const DemoPages = lazy(() => import("./pages"));
const DemoPlanning = lazy(() => import("./planning"));
const DemoSettings = lazy(() => import("./settings"));
import { DemoProvider, useDemo } from "./store";
import "./prototype.css";

type Location = { space: string; view: string; selected?: string };
function readLocation(): Location {
  const params = new URLSearchParams(window.location.hash.slice(1));
  return {
    space: params.get("space") || "home",
    view: params.get("view") || "overview",
    selected: params.get("item") || undefined,
  };
}
export default function PrototypeApp() {
  return (
    <DemoProvider>
      <TooltipProvider>
        <Workspace />
      </TooltipProvider>
    </DemoProvider>
  );
}
function Workspace() {
  const { data, setData, reset, saved } = useDemo();
  const { confirm, confirmation } = useConfirmation();
  const [location, setLocation] = useState(readLocation);
  const [mobile, setMobile] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const isMobile = useIsMobile();
  const toggleSidebar = () => {
    if (isMobile) setMobile((value) => !value);
    else setSidebarOpen((value) => !value);
  };
  const [search, setSearch] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const [query, setQuery] = useState("");
  const [panelSession, setPanelSession] = useState<string>();
  const [panel, setPanel] = useState(false);
  const [prompt, setPrompt] = useState<string>();
  const [dialog, setDialog] = useState<"team" | "chat" | "feedback" | null>(
    null,
  );
  const [activeCall, setActiveCall] = useState(false);
  const [dark, setDark] = useTheme();
  const navigate = (next: Location) => {
    window.location.hash = new URLSearchParams({
      space: next.space,
      view: next.view,
      ...(next.selected ? { item: next.selected } : {}),
    }).toString();
    setLocation(next);
    setMobile(false);
  };
  useEffect(() => {
    const update = () => setLocation(readLocation());
    window.addEventListener("hashchange", update);
    const before = document.title;
    document.title = "Orbital · Design prototype";
    return () => {
      window.removeEventListener("hashchange", update);
      document.title = before;
    };
  }, []);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const target = event.target;
      const editing =
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          !!target.closest("input, textarea, select, [contenteditable=true]"));
      if (
        !editing &&
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "b"
      ) {
        event.preventDefault();
        if (isMobile) setMobile((value) => !value);
        else setSidebarOpen((value) => !value);
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearch((value) => !value);
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "j") {
        event.preventDefault();
        setPanel((value) => !value);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [isMobile]);
  const consume = useCallback(() => setPrompt(undefined), []);
  const askOrb = (text: string) => {
    setPrompt(text);
    setPanel(true);
    setSearch(false);
  };
  const select = (selected?: string) => navigate({ ...location, selected });
  const openChat = (conversationId: string) => {
    setData((current) => ({
      ...current,
      conversations: current.conversations.map((item) =>
        item.id === conversationId ? { ...item, unread: 0 } : item,
      ),
    }));
    navigate({ space: "home", view: "chat", selected: conversationId });
  };
  const openCall = () => {
    setActiveCall(true);
    navigate({ space: "calls", view: "all" });
  };
  const personalSessionId =
    data.sessions.find((session) => !session.taskId)?.id ?? data.sessions[0].id;
  const link = (label: string, next: Location, icon?: React.ReactNode) => (
    <button
      key={`${label}-${next.selected ?? next.view}`}
      className={`demo-nav-link ${icon ? "demo-nav-link-icon" : ""} ${location.view === next.view && location.selected === next.selected ? "is-active" : ""}`}
      onClick={() => navigate(next)}
    >
      {icon}
      {label}
    </button>
  );
  const chatGroup = (
    title: string,
    items: typeof data.conversations,
    create?: "team" | "chat",
  ) => (
    <section className="mt-5 space-y-1">
      <div className="flex items-center">
        <h2 className="flex-1 px-2 py-2 text-[13px] font-medium text-sidebar-foreground/70">
          {title}
        </h2>
        {create && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={create === "team" ? "Create Team" : "New chat"}
            onClick={() => setDialog(create)}
          >
            <Plus />
          </Button>
        )}
      </div>
      {!items.length && (
        <p className="type-caption px-2 py-2 text-muted-foreground">
          No {title.toLowerCase()} yet.
        </p>
      )}
      {items.map((item) => (
        <div
          key={item.id}
          className={`group flex items-center rounded-lg ${location.selected === item.id ? "bg-accent" : "hover:bg-accent/50"}`}
        >
          <button
            className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left"
            onClick={() => openChat(item.id)}
          >
            {
              <ConversationSidebarAvatar
                name={item.name}
                image={
                  item.team
                    ? "/avatars/planet.svg"
                    : data.people.find(
                        (person) =>
                          person.id ===
                          item.members.find((member) => member !== "maya"),
                      )?.image
                }
              />
            }
            <span className="truncate">{item.name}</span>
            {item.unread > 0 && (
              <Badge className="ml-auto">{item.unread}</Badge>
            )}
          </button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`${item.favorite ? "Unfavorite" : "Favorite"} ${item.name}`}
            onClick={() =>
              setData((current) => ({
                ...current,
                conversations: current.conversations.map((value) =>
                  value.id === item.id
                    ? { ...value, favorite: !value.favorite }
                    : value,
                ),
              }))
            }
          >
            <Star
              className={`size-3 ${item.favorite ? "fill-current text-amber-500" : ""}`}
            />
          </Button>
        </div>
      ))}
    </section>
  );
  let content;
  switch (location.space) {
    case "pages":
      content = (
        <DemoPages
          selected={location.selected}
          select={select}
          askOrb={askOrb}
        />
      );
      break;
    case "sprints":
      content = (
        <DemoPlanning
          view={location.view}
          selected={location.selected}
          select={select}
        />
      );
      break;
    case "orb":
      if (location.view === "engineering") {
        content = (
          <EngineeringWorkspace
            key={location.selected}
            taskId={location.selected}
            onOpenPR={(selected) =>
              navigate({ space: "orb", view: "pull-requests", selected })
            }
          />
        );
      } else if (location.view === "pull-requests") {
        content = (
          <PullRequests
            selected={location.selected}
            select={select}
            onTask={(selected) =>
              navigate({ space: "orb", view: "engineering", selected })
            }
          />
        );
      } else {
        content = (
          <DemoOrb
            key={location.selected ?? personalSessionId}
            sessionId={location.selected ?? personalSessionId}
            onConsume={consume}
            onOpenTask={() =>
              navigate({
                space: "orb",
                view: "engineering",
                selected: data.engineeringTasks[0]?.id,
              })
            }
          />
        );
      }
      break;
    case "calendar":
      content = (
        <DemoCalls calendar active={activeCall} setActive={setActiveCall} />
      );
      break;
    case "calls":
      content = <DemoCalls active={activeCall} setActive={setActiveCall} />;
      break;
    case "settings":
      content = <DemoSettings view={location.view} />;
      break;
    default:
      content =
        location.view === "chat" && location.selected ? (
          <DemoChat
            key={location.selected}
            conversationId={location.selected}
            onCall={openCall}
            askOrb={askOrb}
          />
        ) : (
          <Home navigate={navigate} />
        );
  }
  const searchResults = [
    ...data.pages.map((item) => ({
      title: item.title,
      type: "Page",
      action: () =>
        navigate({ space: "pages", view: "all", selected: item.id }),
    })),
    ...data.tickets.map((item) => ({
      title: `${item.key} · ${item.title}`,
      type: "Ticket",
      action: () =>
        navigate({ space: "sprints", view: "tickets", selected: item.id }),
    })),
    ...data.people.map((item) => ({
      title: `${item.name} · ${item.email}`,
      type: "Person",
      action: () => {
        const conversation = data.conversations.find(
          (value) => !value.team && value.members.includes(item.id),
        );
        if (conversation) openChat(conversation.id);
        else {
          const conversationId = id();
          setData((current) => ({
            ...current,
            conversations: [
              ...current.conversations,
              {
                id: conversationId,
                name: item.name,
                team: false,
                favorite: false,
                members: ["maya", item.id],
                messages: [],
                unread: 0,
              },
            ],
          }));
          openChat(conversationId);
        }
      },
    })),
    ...data.conversations.map((item) => ({
      title: item.name,
      type: "Conversation",
      action: () => openChat(item.id),
    })),
  ].filter((item) => item.title.toLowerCase().includes(query.toLowerCase()));
  return (
    <div
      className={`demo-workspace ${sidebarOpen ? "" : "is-sidebar-collapsed"}`}
    >
      {confirmation}
      <KeyboardShortcutsDialog open={shortcuts} onOpenChange={setShortcuts} />
      <nav className={`demo-rail ${spaceRailClassName}`} aria-label="Spaces">
        {spaces.map((space) => (
          <SpaceRailItem
            key={space.id}
            icon={space.icon}
            label={space.name}
            active={location.space === space.id}
            onClick={() => {
              navigate({
                space: space.id,
                view: space.id === "sprints" ? "board" : "overview",
              });
              setSidebarOpen(true);
              if (isMobile) setMobile(true);
            }}
          />
        ))}
        <div className="mt-auto flex w-full flex-col items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Settings"
            onClick={() => navigate({ space: "settings", view: "profile" })}
          >
            <Settings />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Account menu for ${data.people[0].name}`}
                />
              }
            >
              <ProfileAvatar {...data.people[0]} size="sm" />
            </DropdownMenuTrigger>
            <DropdownMenuContent side="right" align="end" className="w-52">
              <DropdownMenuItem
                onClick={() => navigate({ space: "settings", view: "profile" })}
              >
                Your profile
              </DropdownMenuItem>
              <DropdownMenuCheckboxItem
                indicator="switch"
                checked={dark}
                onCheckedChange={setDark}
              >
                Dark mode
              </DropdownMenuCheckboxItem>
              <DropdownMenuItem onClick={() => setDialog("feedback")}>
                Share feedback
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setShortcuts(true)}>
                <Keyboard /> Keyboard shortcuts
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() =>
                  confirm(
                    "Reset all prototype changes in this browser?",
                    () => {
                      reset();
                      navigate({ space: "home", view: "overview" });
                    },
                  )
                }
              >
                Reset demo
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  window.location.href = "/welcome";
                }}
              >
                Back to landing
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => {
                  window.location.href = "/welcome";
                }}
              >
                Log out of demo
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </nav>
      <aside
        className={`demo-sidebar ${mobile ? "is-open" : ""}`}
        aria-label="Workspace sidebar"
        id="demo-workspace-sidebar"
        inert={!isMobile && !sidebarOpen}
      >
        <header className="flex h-12 shrink-0 items-center px-2">
          <h2 className="type-title capitalize">
            {location.space === "orb" ? "Orb" : location.space}
          </h2>
          <Button
            variant="ghost"
            size="icon-sm"
            className="ml-auto"
            aria-label="Search or ask Orb"
            title="Search or ask Orb (⌘K / Ctrl K)"
            onClick={() => setSearch(true)}
          >
            <Search />
          </Button>
          <SidebarToggleButton
            aria-label="Collapse sidebar"
            aria-expanded={isMobile ? mobile : sidebarOpen}
            aria-controls="demo-workspace-sidebar"
            onClick={toggleSidebar}
          />
        </header>
        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
          {location.space === "home" && (
            <>
              {link(
                "Overview",
                { space: "home", view: "overview" },
                <House className="size-4 shrink-0" />,
              )}
              {chatGroup(
                "Favorites",
                data.conversations.filter((item) => item.favorite),
              )}
              {chatGroup(
                "Teams",
                data.conversations.filter((item) => item.team),
                "team",
              )}
              {chatGroup(
                "Chats",
                data.conversations.filter((item) => !item.team),
                "chat",
              )}
            </>
          )}
          {location.space === "pages" && (
            <>
              {data.pages.some((page) => page.favorite) && (
                <>
                  <h2 className="px-3 pt-3 text-muted-foreground">Favorites</h2>
                  {data.pages
                    .filter((page) => page.favorite)
                    .map((page) => (
                      <div key={page.id}>
                        {link(page.title, {
                          space: "pages",
                          view: "all",
                          selected: page.id,
                        })}
                      </div>
                    ))}
                </>
              )}
              {link("All pages", { space: "pages", view: "all" })}
              {data.pages.map((page) => (
                <div key={page.id} className="flex items-center">
                  {link(page.title, {
                    space: "pages",
                    view: "all",
                    selected: page.id,
                  })}
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`${page.favorite ? "Unfavorite" : "Favorite"} ${page.title}`}
                    onClick={() =>
                      setData((current) => ({
                        ...current,
                        pages: current.pages.map((item) =>
                          item.id === page.id
                            ? { ...item, favorite: !item.favorite }
                            : item,
                        ),
                      }))
                    }
                  >
                    <Star
                      className={
                        page.favorite ? "fill-current text-amber-500" : ""
                      }
                    />
                  </Button>
                </div>
              ))}
            </>
          )}
          {location.space === "sprints" &&
            ["Board", "Backlog", "Tickets", "Sprints", "Versions"].map(
              (label) =>
                link(label === "Versions" ? "Fix versions" : label, {
                  space: "sprints",
                  view: label.toLowerCase(),
                }),
            )}
          {location.space === "orb" && (
            <>
              <Button
                variant="outline"
                className="w-full"
                onClick={() => {
                  const sessionId = id();
                  setData((current) => ({
                    ...current,
                    sessions: [
                      ...current.sessions,
                      { id: sessionId, name: "New conversation", messages: [] },
                    ],
                  }));
                  navigate({ space: "orb", view: "chat", selected: sessionId });
                }}
              >
                + New chat
              </Button>

              <div className="mt-3">
                {link("Pull requests", { space: "orb", view: "pull-requests" })}
              </div>
              <h2 className="mt-4 px-2 py-2 text-muted-foreground">Chats</h2>
              <div>
                {data.sessions.map((session) =>
                  link(session.name, {
                    space: "orb",
                    view: session.taskId ? "engineering" : "chat",
                    selected: session.taskId ?? session.id,
                  }),
                )}
              </div>
            </>
          )}
          {location.space === "calls" && (
            <>
              <CallNavigation
                events={data.events}
                onOpen={openCall}
                onFavorite={(eventId) =>
                  setData((current) => ({
                    ...current,
                    events: current.events.map((event) =>
                      event.id === eventId
                        ? { ...event, favorite: !event.favorite }
                        : event,
                    ),
                  }))
                }
              />
            </>
          )}
          {location.space === "calendar" && (
            <p className="px-2 text-muted-foreground">Your personal schedule</p>
          )}
          {location.space === "settings" && (
            <>
              {link(
                "Profile",
                { space: "settings", view: "profile" },
                <UserRound className="size-4 shrink-0" />,
              )}
              {link(
                "Repositories",
                {
                  space: "settings",
                  view: "repositories",
                },
                <GitBranch className="size-4 shrink-0" />,
              )}
            </>
          )}
        </div>
      </aside>
      <main className="demo-main">
        <header className="demo-topbar">
          <div className="flex items-center gap-1">
            <SidebarToggleButton
              className={sidebarOpen ? "md:hidden" : undefined}
              aria-label="Expand sidebar"
              aria-expanded={isMobile ? mobile : sidebarOpen}
              aria-controls="demo-workspace-sidebar"
              onClick={toggleSidebar}
            />
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Go back"
              onClick={() => history.back()}
            >
              <ArrowLeft />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className={sidebarOpen ? "md:hidden" : undefined}
              aria-label="Search or ask Orb"
              onClick={() => setSearch(true)}
            >
              <Search />
            </Button>
          </div>
          <div />
          <div className="flex items-center justify-end gap-2">
            <Badge variant="outline" className="hidden sm:inline-flex">
              Design demo
            </Badge>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Open Orb panel, Command J"
              onClick={() => setPanel(!panel)}
            >
              <OrbIcon className="size-6" />
            </Button>
          </div>
        </header>
        {!saved && (
          <p role="status" className="px-5 text-destructive">
            Browser storage is unavailable or full. This session still works,
            but changes may not persist.
          </p>
        )}
        <div className="demo-canvas">
          <Suspense fallback={<LoadingSkeleton variant="editor" />}>
            {content}
          </Suspense>
        </div>
      </main>
      <SidePanel
        id="prototype-orb"
        title="Orb"
        titleIcon={<OrbIcon className="size-4" />}
        headerActions={
          <div className="ml-auto flex items-center gap-1">
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Orb chat history"
                    title="Chat history"
                  />
                }
              >
                <History />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="max-h-80 w-64 overflow-y-auto"
              >
                {data.sessions.map((session) => (
                  <DropdownMenuItem
                    key={session.id}
                    onClick={() => setPanelSession(session.id)}
                  >
                    {session.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="New Orb chat"
              title="New chat"
              onClick={() => {
                const sessionId = id();
                setData((current) => ({
                  ...current,
                  sessions: [
                    ...current.sessions,
                    { id: sessionId, name: "New conversation", messages: [] },
                  ],
                }));
                setPanelSession(sessionId);
                setPrompt(undefined);
              }}
            >
              <Plus />
            </Button>
          </div>
        }
        open={panel}
        onOpenChange={setPanel}
        width="30rem"
        modal={false}
      >
        <Suspense fallback={<LoadingSkeleton variant="chat" />}>
          <DemoOrb
            key={panelSession ?? personalSessionId}
            sessionId={panelSession ?? personalSessionId}
            prompt={prompt}
            compact
            onOpenTask={() => {
              setPanel(false);
              navigate({
                space: "orb",
                view: "engineering",
                selected: data.engineeringTasks[0]?.id,
              });
            }}
            onConsume={consume}
          />
        </Suspense>
      </SidePanel>
      <Dialog open={search} onOpenChange={setSearch}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Search or ask Orb</DialogTitle>
          </DialogHeader>
          <Input
            aria-label="Search anything"
            placeholder="Search anything"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className="h-80 space-y-1 overflow-y-auto">
            {query && (
              <Button
                className="w-full justify-start"
                variant="secondary"
                onClick={() => askOrb(query)}
              >
                <OrbIcon />
                Ask Orb: {query}
              </Button>
            )}
            {searchResults.map((item, index) => (
              <button
                key={`${item.type}-${index}`}
                className="demo-nav-link"
                onClick={() => {
                  item.action();
                  setSearch(false);
                }}
              >
                <span className="type-caption block text-muted-foreground">
                  {item.type}
                </span>
                {item.title}
              </button>
            ))}
            {!searchResults.length && (
              <p className="p-3 text-muted-foreground">
                No matching content. Ask Orb to help with the next step.
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!dialog}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dialog === "team"
                ? "Create Team"
                : dialog === "chat"
                  ? "New chat"
                  : "Share feedback"}
            </DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const text = String(form.get("name")).trim();
              if (!text) return;
              if (dialog === "feedback")
                setData((current) => ({
                  ...current,
                  feedback: [...current.feedback, text],
                }));
              else {
                const conversationId = id();
                const person = data.people.find((item) => item.id === text);
                setData((current) => ({
                  ...current,
                  conversations: [
                    ...current.conversations,
                    {
                      id: conversationId,
                      name: person?.name ?? text,
                      team: dialog === "team",
                      favorite: false,
                      members:
                        dialog === "team"
                          ? data.people.map((item) => item.id)
                          : ["maya", text],
                      messages: [],
                      unread: 0,
                    },
                  ],
                }));
                openChat(conversationId);
              }
              setDialog(null);
            }}
          >
            <Field>
              <FieldLabel htmlFor="new-name">
                {dialog === "chat"
                  ? "Person"
                  : dialog === "team"
                    ? "Team name"
                    : "Your feedback (saved in this browser only)"}
              </FieldLabel>
              {dialog === "chat" ? (
                <select
                  id="new-name"
                  name="name"
                  className="rounded-lg border bg-background p-2"
                >
                  {data.people.slice(1).map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name} · {person.email}
                    </option>
                  ))}
                </select>
              ) : (
                <Input id="new-name" name="name" required maxLength={500} />
              )}
            </Field>
            <Button type="submit">
              {dialog === "feedback" ? "Save feedback locally" : "Create"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
function Home({ navigate }: { navigate: (location: Location) => void }) {
  const { data } = useDemo();
  const mine = data.tickets.filter(
    (item) => item.assignee === "maya" && item.status !== "Done",
  );
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <header>
        <h1 className="type-page-title">
          Hello, {data.people[0].name.split(" ")[0]}
        </h1>
        <p className="mt-2 text-muted-foreground">
          Your priorities and what’s coming up, across your Teams.
        </p>
      </header>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          { label: "My open tickets", count: mine.length },
          {
            label: "In progress",
            count: data.tickets.filter((item) => item.status === "In progress")
              .length,
          },
          {
            label: "Awaiting review",
            count: data.tickets.filter((item) => item.status === "Review")
              .length,
          },
          { label: "Sprints", count: data.sprints.length },
        ].map((stat) => (
          <button
            key={stat.label}
            className="rounded-lg border p-4 text-left hover:bg-accent/40"
            onClick={() =>
              navigate({
                space: "sprints",
                view: stat.label === "Sprints" ? "sprints" : "tickets",
              })
            }
          >
            <p className="type-caption text-muted-foreground">{stat.label}</p>
            <p className="mt-3 text-3xl font-semibold">{stat.count}</p>
          </button>
        ))}
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[2fr_1fr]">
        <div className="grid gap-5">
          <section className="space-y-3 rounded-lg border p-4">
            <h2 className="type-section-title">My tickets</h2>
            {mine.map((ticket) => (
              <button
                key={ticket.id}
                className="flex w-full items-center justify-between gap-3 rounded-lg p-3 text-left hover:bg-accent/40"
                onClick={() =>
                  navigate({
                    space: "sprints",
                    view: "tickets",
                    selected: ticket.id,
                  })
                }
              >
                <span>
                  <strong className="type-label block">{ticket.title}</strong>
                  <span className="type-caption text-muted-foreground">
                    {ticket.key} · Launch crew
                  </span>
                </span>
                <Badge variant="outline">{ticket.status}</Badge>
              </button>
            ))}
          </section>
          <section className="space-y-3 rounded-lg border p-4">
            <h2 className="type-section-title">Active sprints</h2>
            {data.sprints.map((sprint) => (
              <button
                key={sprint.id}
                className="demo-nav-link"
                onClick={() => navigate({ space: "sprints", view: "board" })}
              >
                {sprint.name}
                <span className="type-caption block text-muted-foreground">
                  {
                    data.tickets.filter(
                      (item) =>
                        item.sprint === sprint.id && item.status === "Done",
                    ).length
                  }{" "}
                  completed · ends {sprint.end}
                </span>
              </button>
            ))}
          </section>
        </div>
        <div className="grid gap-5">
          <section className="space-y-4 rounded-lg border p-4">
            <h2 className="type-section-title">Coming up</h2>
            {data.events.map((event) => (
              <button
                key={event.id}
                className="demo-nav-link"
                onClick={() => navigate({ space: "calendar", view: "all" })}
              >
                {event.title}
                <span className="type-caption block text-muted-foreground">
                  {event.date} · {event.time}
                </span>
              </button>
            ))}
          </section>
          <section className="space-y-3 rounded-lg border p-4">
            <h2 className="type-section-title">Stay informed</h2>
            <p className="text-muted-foreground">
              Alex shared the onboarding brief with Launch crew.
            </p>
            <Button
              variant="outline"
              onClick={() =>
                navigate({ space: "pages", view: "all", selected: "brief" })
              }
            >
              Read the brief
            </Button>
          </section>{" "}
        </div>
      </div>
    </div>
  );
}

function CallNavigation({
  events,
  onOpen,
  onFavorite,
}: {
  events: import("./model").Event[];
  onOpen: () => void;
  onFavorite: (id: string) => void;
}) {
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const dateKey = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const groups = new Map<string, typeof events>();
  for (const event of [...events].sort(
    (a, b) => b.date.localeCompare(a.date) || a.time.localeCompare(b.time),
  )) {
    const label =
      event.date === dateKey(today)
        ? "Today"
        : event.date === dateKey(yesterday)
          ? "Yesterday"
          : new Date(`${event.date}T12:00:00`).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              year: "numeric",
            });
    groups.set(label, [...(groups.get(label) ?? []), event]);
  }
  const renderGroup = (title: string, items: typeof events) => (
    <section key={title} className="mt-4 space-y-1">
      <h2 className="px-2 py-2 text-[13px] font-medium text-sidebar-foreground/70">
        {title}
      </h2>
      {items.length === 0 && (
        <p className="type-caption px-4 py-2 text-muted-foreground">
          No favorites yet.
        </p>
      )}
      {items.map((event) => (
        <div
          key={event.id}
          className="group flex items-center gap-1 rounded-md hover:bg-accent/40"
        >
          <button
            className="demo-nav-link demo-nav-link-icon min-w-0 flex-1 gap-2"
            onClick={onOpen}
          >
            <Phone className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 truncate">
              {event.title}
              <span className="type-caption block text-muted-foreground">
                {event.time}
              </span>
            </span>
          </button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`${event.favorite ? "Unfavorite" : "Favorite"} ${event.title}`}
            onClick={() => onFavorite(event.id)}
            className={
              event.favorite
                ? "text-amber-500"
                : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            }
          >
            <Star className={event.favorite ? "fill-current" : ""} />
          </Button>
        </div>
      ))}
    </section>
  );
  return (
    <>
      {renderGroup(
        "Favorites",
        events.filter((event) => event.favorite),
      )}
      {Array.from(groups, ([title, items]) => renderGroup(title, items))}
    </>
  );
}
