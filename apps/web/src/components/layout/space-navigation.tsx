import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { useAccess } from "@/features/access/access-gate";
import { AssistantSidebar } from "@/features/agent/assistant-sidebar";
import { ConversationsSidebar } from "@/features/chat/chat-provider";
import { PagesSidebar } from "@/features/pages/pages-sidebar";
import {
  Link,
  useNavigate,
  useRouterState,
  useSearch,
} from "@tanstack/react-router";
import {
  CalendarDays,
  CalendarRange,
  House,
  Layers,
  LayoutGrid,
  ListTodo,
  Phone,
  SquareText,
  Tag,
} from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { spaces } from "./app-spaces";
import { HistoryNavigation } from "./history-navigation";
import { SpaceRailItem, spaceRailClassName } from "./space-rail-item";
import { GlobalSearch } from "./global-search";

type SpaceId = (typeof spaces)[number]["id"];
type Path =
  | "/"
  | "/calls"
  | "/calendar"
  | "/chat"
  | "/board"
  | "/docs"
  | "/pages"
  | "/releases"
  | "/sprints"
  | "/sprints/board"
  | "/sprints/backlog"
  | "/sprints/tickets"
  | "/sprints/versions";
export function useCurrentSpace() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const search = useSearch({ strict: false });
  return spaces.find(
    (space) =>
      space.id ===
      (path === "/chat" && search.assistant
        ? "orb"
        : path === "/calls"
          ? "calls"
          : path === "/calendar"
            ? "calendar"
            : path === "/docs" || path.startsWith("/pages")
              ? "pages"
              : path === "/releases" ||
                  path.startsWith("/sprints") ||
                  path === "/board"
                ? "sprints"
                : "home"),
  )!;
}
export function SpaceRail({ footer }: { footer?: ReactNode }) {
  const current = useCurrentSpace();
  const { data: access } = useAccess();
  const navigate = useNavigate();
  const { setOpen, setOpenMobile, isMobile } = useSidebar();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const search = useSearch({ strict: false });
  const visited = useRef<
    Partial<
      Record<
        SpaceId,
        {
          path: Path;
          conversation?: string;
          pageId?: string;
          team?: string;
          assistant?: boolean;
          assistantSession?: string;
        }
      >
    >
  >({});
  useEffect(() => {
    if (path === "/settings" || path === "/admin") return;
    visited.current[current.id] = {
      path: (path.startsWith("/pages/") ? "/pages" : path) as Path,
      pageId: path.startsWith("/pages/") ? path.split("/")[2] : undefined,
      conversation: search.conversation,
      assistant: search.assistant,
      assistantSession: search.assistantSession,
      team: search.team,
    };
  }, [
    current.id,
    path,
    search.conversation,
    search.team,
    search.assistant,
    search.assistantSession,
  ]);
  function switchSpace(space: (typeof spaces)[number]) {
    if (isMobile) setOpenMobile(true);
    else setOpen(true);
    if (space.id === current.id && path !== "/settings" && path !== "/admin")
      return;
    const last = visited.current[space.id];
    if (space.id === "pages" && last?.pageId) {
      void navigate({ to: "/pages/$pageId", params: { pageId: last.pageId } });
      return;
    }
    void navigate({
      to: last?.path ?? space.to,
      search:
        last?.path === "/chat"
          ? {
              conversation: last.conversation,
              assistant: last.assistant,
              assistantSession: last.assistantSession,
            }
          : space.id === "orb"
            ? { assistant: true }
            : space.id === "sprints"
              ? { team: last?.team }
              : {},
    });
  }
  return (
    <>
      <div className="w-14 shrink-0" aria-hidden="true" />
      <nav
        aria-label="Spaces"
        className={`fixed inset-y-0 left-0 z-40 ${spaceRailClassName} md:pt-4`}
      >
        {spaces.map((space) => (
          <SpaceRailItem
            key={space.id}
            icon={space.icon}
            label={space.name}
            active={current.id === space.id}
            disabled={space.id === "calls" && access?.kind === "guest"}
            tooltip={
              space.id === "calls" && access?.kind === "guest"
                ? "Calls aren’t included in guest access"
                : space.name
            }
            onClick={() => switchSpace(space)}
          />
        ))}
        <div className="mt-auto flex w-full flex-col items-center gap-2">
          {footer}
        </div>
      </nav>
    </>
  );
}
export function WorkspaceSidebar() {
  return (
    <Sidebar variant="floating" offset="3.5rem">
      <SidebarHeader className="h-14 shrink-0 justify-center">
        <SpaceSidebarHeader />
      </SidebarHeader>
      <SidebarContent>
        <SpaceSidebarContent />
      </SidebarContent>
    </Sidebar>
  );
}
export function SpaceSidebarHeader() {
  const current = useCurrentSpace();
  return (
    <div className="flex min-w-0 items-center justify-between gap-2 px-2">
      <span className="type-title truncate">{current.name}</span>
      <div className="flex shrink-0 items-center gap-1">
        <GlobalSearch compact />
        <SidebarTrigger className="shrink-0" />
      </div>
    </div>
  );
}
export function WorkspaceHeaderNavigation() {
  const { state, isMobile } = useSidebar();
  return (
    <>
      {(isMobile || state === "collapsed") && <SidebarTrigger />}
      <HistoryNavigation />
    </>
  );
}

const navigation = {
  calls: [{ to: "/calls", title: "All calls", icon: Phone }],
  calendar: [{ to: "/calendar", title: "Calendar", icon: CalendarDays }],
  home: [{ to: "/", title: "Overview", icon: House }],
  pages: [{ to: "/pages", title: "All pages", icon: SquareText }],
  sprints: [
    { to: "/sprints/board", title: "Board", icon: LayoutGrid },
    { to: "/sprints/backlog", title: "Backlog", icon: Layers },
    { to: "/sprints/tickets", title: "Tickets", icon: ListTodo },
    { to: "/sprints", title: "Sprints", icon: CalendarRange },
    { to: "/sprints/versions", title: "Fix versions", icon: Tag },
  ],
} as const;
export function SpaceSidebarContent() {
  const current = useCurrentSpace();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const { setOpenMobile } = useSidebar();
  const search = useSearch({ strict: false });
  if (current.id === "pages") return <PagesSidebar />;
  if (current.id === "orb") return <AssistantSidebar />;
  return (
    <>
      <SidebarGroup>
        {current.id !== "home" && current.id !== "sprints" && (
          <SidebarGroupLabel>{current.name}</SidebarGroupLabel>
        )}
        <SidebarGroupContent>
          <SidebarMenu>
            {navigation[current.id].map((item) => (
              <SidebarMenuItem key={item.to}>
                <SidebarMenuButton
                  className="pl-2"
                  isActive={
                    path === item.to ||
                    (item.to === "/sprints/tickets" &&
                      path.startsWith("/sprints/teams/"))
                  }
                  render={
                    <Link
                      to={item.to}
                      search={
                        current.id === "sprints"
                          ? {
                              team:
                                search.team ??
                                (path.startsWith("/sprints/teams/")
                                  ? path.split("/")[3]
                                  : undefined),
                            }
                          : {}
                      }
                    />
                  }
                  onClick={() => setOpenMobile(false)}
                >
                  <span>{item.title}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
      {current.id === "home" && <ConversationsSidebar />}
    </>
  );
}
