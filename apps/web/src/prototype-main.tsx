import { LoadingSkeleton } from "@/components/loading";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Navigate,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

// Separate static entry: authentication, API providers and LiveKit are never loaded.
const Landing = lazy(() => import("./features/landing/landing-page"));
const Demo = lazy(() => import("./features/prototype/prototype-app"));
const root = createRootRoute({ component: Outlet });
const router = createRouter({
  routeTree: root.addChildren([
    createRoute({
      getParentRoute: () => root,
      path: "/",
      component: () => <Navigate to="/welcome" replace />,
    }),
    createRoute({
      getParentRoute: () => root,
      path: "/welcome",
      component: () => (
        <Suspense fallback={<LoadingSkeleton variant="editor" />}>
          <Landing />
        </Suspense>
      ),
    }),
    createRoute({
      getParentRoute: () => root,
      path: "/demo",
      component: () => (
        <Suspense fallback={<LoadingSkeleton variant="chat" />}>
          <Demo />
        </Suspense>
      ),
    }),
    createRoute({
      getParentRoute: () => root,
      path: "/login",
      component: () => <Navigate to="/demo" replace />,
    }),
    createRoute({
      getParentRoute: () => root,
      path: "/signup",
      component: () => <Navigate to="/demo" replace />,
    }),
  ]),
});
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
