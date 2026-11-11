import { SidebarHierarchy } from "@/components/layout/sidebar-hierarchy";
import { LoadingSkeleton } from "@/components/loading";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useQuery } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { pagesApi, type Page } from "./api";

export function PagesSidebar() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const { setOpenMobile } = useSidebar();
  const pages = useQuery({
    queryKey: ["pages", "list"],
    queryFn: () => pagesApi<Page[]>(),
    refetchInterval: 5000,
  });
  return (
    <SidebarHierarchy
      label="All pages"
      isActive={path === "/pages"}
      render={<Link to="/pages" />}
      onNavigate={() => setOpenMobile(false)}
    >
      <SidebarMenu>
        {pages.data?.map((page) => (
          <SidebarMenuItem key={page.id}>
            <SidebarMenuButton
              className="pl-6 font-normal text-sidebar-foreground data-active:font-medium"
              isActive={path === `/pages/${page.id}`}
              render={<Link to="/pages/$pageId" params={{ pageId: page.id }} />}
              title={page.title}
              onClick={() => setOpenMobile(false)}
            >
              <span className="truncate">{page.title}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
      {pages.isPending && (
        <LoadingSkeleton variant="list" label="Loading pages" />
      )}
      {pages.isError && (
        <button
          type="button"
          className="type-caption px-2 py-2 text-muted-foreground hover:underline"
          onClick={() => void pages.refetch()}
        >
          Couldn’t load pages. Retry
        </button>
      )}
    </SidebarHierarchy>
  );
}
