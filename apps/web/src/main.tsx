import { shouldRetryQuery } from "@/lib/query-policy";
import Shell from "@/components/layout/app-shell";
import CallsPage from "@/features/calls/calls-page";
import { PersonalWidgets } from "@/features/widgets/personal-widgets";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Navigate,
  Outlet,
  RouterProvider,
  useSearch,
} from "@tanstack/react-router";
import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";

import { LoadingSkeleton, OrbitalLoader } from "@/components/loading";
import { AuthPage } from "@/features/auth/auth-page";
import "./styles.css";
const PrototypeApp = lazy(() => import("./features/prototype/prototype-app"));
const SettingsPage = lazy(() => import("./features/access/settings-page"));
const AdminPage = lazy(() => import("./features/access/admin-page"));
const LandingPage = lazy(() => import("./features/landing/landing-page"));
const TicketWorkflow = lazy(() => import("./features/agent/ticket-workflow"));
const AgentPage = lazy(() => import("./features/agent/agent-page"));
const ChatPage = lazy(() => import("./features/chat/chat-page"));
const PagesHome = lazy(() => import("./features/pages/pages-home"));
const PageDetail = lazy(() => import("./features/pages/page-detail"));
const TicketPage = lazy(() => import("./features/sprints/ticket-page"));
const SprintsPage = lazy(() => import("./features/sprints/sprints-page"));
function ChatOrAgent() {
  const search = useSearch({ strict: false });
  if (!search.assistant) return <ChatPage />;
  if (search.workflow) return <TicketWorkflow />;
  return <AgentPage />;
}
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: shouldRetryQuery } },
});
const rootRoute = createRootRoute({ component: Outlet });
const workspaceRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "_workspace",
  component: Shell,
});
const HomePage = lazy(() => import("@/features/home/home-page"));
const routes = [
  createRoute({
    getParentRoute: () => workspaceRoute,
    path: "/settings",
    component: () => (
      <Suspense fallback={<LoadingSkeleton variant="editor" />}>
        <SettingsPage />
      </Suspense>
    ),
  }),
  createRoute({
    getParentRoute: () => workspaceRoute,
    path: "/admin",
    component: () => (
      <Suspense fallback={<LoadingSkeleton variant="table" />}>
        <AdminPage />
      </Suspense>
    ),
  }),
  createRoute({
    getParentRoute: () => workspaceRoute,
    path: "/sprints/teams/$teamId/tickets/$ticketId",
    validateSearch: (
      search: Record<string, unknown>,
    ): { edit?: boolean; status?: string } => ({
      edit: search.edit === true || search.edit === "true" ? true : undefined,
      status: typeof search.status === "string" ? search.status : undefined,
    }),
    component: () => (
      <Suspense
        fallback={<LoadingSkeleton variant="editor" label="Loading ticket" />}
      >
        <TicketPage />
      </Suspense>
    ),
  }),
  createRoute({
    getParentRoute: () => workspaceRoute,
    path: "/calls",
    validateSearch: (
      s: Record<string, unknown>,
    ): { call?: string; view?: "scheduled" | "missed" } => ({
      call: typeof s.call === "string" ? s.call : undefined,
      view: s.view === "scheduled" || s.view === "missed" ? s.view : undefined,
    }),
    component: CallsPage,
  }),
  createRoute({
    getParentRoute: () => workspaceRoute,
    path: "/calendar",
    component: () => (
      <div className="space-y-4 overflow-y-auto p-6">
        <h1 className="type-page-title">Calendar</h1>
        <div className="w-full min-w-0">
          <PersonalWidgets kinds={["event"]} layout="full" />
        </div>
      </div>
    ),
  }),
  createRoute({
    getParentRoute: () => workspaceRoute,
    path: "/sprints/board",
    validateSearch: (
      search: Record<string, unknown>,
    ): { team?: string; sprint?: string } => ({
      team: typeof search.team === "string" ? search.team : undefined,
      sprint:
        typeof search.sprint === "string" &&
        /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(search.sprint)
          ? search.sprint
          : undefined,
    }),
    component: () => (
      <Suspense
        fallback={<LoadingSkeleton variant="board" label="Loading planning" />}
      >
        <SprintsPage view="board" />
      </Suspense>
    ),
  }),
  createRoute({
    getParentRoute: () => workspaceRoute,
    path: "/sprints/backlog",
    validateSearch: (
      search: Record<string, unknown>,
    ): { team?: string; q?: string } => ({
      team: typeof search.team === "string" ? search.team : undefined,
      q: typeof search.q === "string" ? search.q.slice(0, 200) : undefined,
    }),
    component: () => (
      <Suspense
        fallback={<LoadingSkeleton variant="board" label="Loading planning" />}
      >
        <SprintsPage view="backlog" />
      </Suspense>
    ),
  }),
  createRoute({
    getParentRoute: () => workspaceRoute,
    path: "/sprints/tickets",
    validateSearch: (
      search: Record<string, unknown>,
    ): { team?: string; q?: string } => ({
      team: typeof search.team === "string" ? search.team : undefined,
      q: typeof search.q === "string" ? search.q.slice(0, 200) : undefined,
    }),
    component: () => (
      <Suspense
        fallback={<LoadingSkeleton variant="board" label="Loading planning" />}
      >
        <SprintsPage view="tickets" />
      </Suspense>
    ),
  }),
  createRoute({
    getParentRoute: () => workspaceRoute,
    path: "/sprints",
    validateSearch: (search: Record<string, unknown>): { team?: string } => ({
      team: typeof search.team === "string" ? search.team : undefined,
    }),
    component: () => (
      <Suspense
        fallback={<LoadingSkeleton variant="board" label="Loading planning" />}
      >
        <SprintsPage view="sprints" />
      </Suspense>
    ),
  }),
  createRoute({
    getParentRoute: () => workspaceRoute,
    path: "/sprints/versions",
    validateSearch: (search: Record<string, unknown>): { team?: string } => ({
      team: typeof search.team === "string" ? search.team : undefined,
    }),
    component: () => (
      <Suspense
        fallback={<LoadingSkeleton variant="board" label="Loading planning" />}
      >
        <SprintsPage view="versions" />
      </Suspense>
    ),
  }),
  createRoute({
    getParentRoute: () => workspaceRoute,
    path: "/releases",
    component: () => <Navigate to="/sprints/board" replace />,
  }),
  createRoute({
    getParentRoute: () => workspaceRoute,
    path: "/",
    component: () => (
      <Suspense
        fallback={<LoadingSkeleton variant="board" label="Loading Home" />}
      >
        <HomePage />
      </Suspense>
    ),
  }),
  createRoute({
    getParentRoute: () => workspaceRoute,
    path: "/planning",
    component: () => <Navigate to="/chat" replace />,
  }),
  createRoute({
    getParentRoute: () => workspaceRoute,
    path: "/board",
    component: () => <Navigate to="/sprints/board" replace />,
  }),
  createRoute({
    getParentRoute: () => workspaceRoute,
    path: "/chat",
    validateSearch: (
      search: Record<string, unknown>,
    ): {
      conversation?: string;
      message?: string;
      assistant?: boolean;
      sourcePage?: string;
      sourceConversation?: string;
      assistantSession?: string;
      workflow?: boolean;
    } => ({
      assistant:
        search.assistant === true || search.assistant === "true"
          ? true
          : undefined,
      sourceConversation:
        typeof search.sourceConversation === "string"
          ? search.sourceConversation
          : undefined,
      assistantSession:
        typeof search.assistantSession === "string"
          ? search.assistantSession
          : undefined,
      workflow:
        search.workflow === true || search.workflow === "true"
          ? true
          : undefined,
      sourcePage:
        typeof search.sourcePage === "string" ? search.sourcePage : undefined,
      conversation:
        typeof search.conversation === "string"
          ? search.conversation
          : undefined,
      message: typeof search.message === "string" ? search.message : undefined,
    }),
    component: () => (
      <Suspense
        fallback={
          <LoadingSkeleton variant="chat" label="Loading conversations" />
        }
      >
        <ChatOrAgent />
      </Suspense>
    ),
  }),
  createRoute({
    getParentRoute: () => workspaceRoute,
    path: "/docs",
    component: () => <Navigate to="/pages" replace />,
  }),
  createRoute({
    getParentRoute: () => workspaceRoute,
    path: "/pages",
    component: () => (
      <Suspense
        fallback={<LoadingSkeleton variant="table" label="Loading pages" />}
      >
        <PagesHome />
      </Suspense>
    ),
  }),
  createRoute({
    getParentRoute: () => workspaceRoute,
    path: "/pages/$pageId",
    component: () => (
      <Suspense
        fallback={<LoadingSkeleton variant="editor" label="Loading page" />}
      >
        <PageDetail />
      </Suspense>
    ),
  }),
];
const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  component: () => <AuthPage mode="login" />,
});
const signupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/signup",
  component: () => <AuthPage mode="signup" />,
});
const landingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/welcome",
  component: () => (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center">
          <OrbitalLoader className="size-9" label="Loading Orbital" />
        </div>
      }
    >
      <LandingPage />
    </Suspense>
  ),
});
const router = createRouter({
  routeTree: rootRoute.addChildren([
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/demo",
      component: () => (
        <Suspense
          fallback={<LoadingSkeleton variant="chat" label="Loading demo" />}
        >
          <PrototypeApp />
        </Suspense>
      ),
    }),
    landingRoute,
    loginRoute,
    signupRoute,
    workspaceRoute.addChildren(routes),
  ]),
});
declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </React.StrictMode>,
);
