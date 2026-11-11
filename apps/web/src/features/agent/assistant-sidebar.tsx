import { SidebarHierarchy } from "@/components/layout/sidebar-hierarchy";
import { LoadingSkeleton } from "@/components/loading";
import { Button } from "@/components/ui/button";
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { assistantApi } from "@/features/agent/api";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearch } from "@tanstack/react-router";
import type { AssistantSession } from "@teamspace/shared";
import { Plus } from "lucide-react";
import { useAssistantEntry } from "./assistant-entry";
export function AssistantSidebar() {
  const { startNewChat } = useAssistantEntry();
  const search = useSearch({ strict: false }),
    { setOpenMobile } = useSidebar();
  const sessions = useQuery({
    queryKey: ["assistant", "sessions"],
    queryFn: () => assistantApi<AssistantSession[]>("/sessions"),
  });
  return (
    <>
      <SidebarGroup>
        <Button
          variant="outline"
          className="justify-start"
          onClick={() => {
            setOpenMobile(false);
            startNewChat();
          }}
        >
          <Plus />
          New chat
        </Button>
      </SidebarGroup>
      <SidebarHierarchy label="Chats">
        {sessions.isPending ? (
          <LoadingSkeleton variant="chat" label="Loading Orb chats" />
        ) : sessions.isError ? (
          <div className="space-y-2 px-2">
            <p role="alert" className="type-caption text-muted-foreground">
              Chats couldn’t load.
            </p>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void sessions.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : (
          <SidebarMenu>
            {!sessions.data?.length && (
              <li className="type-caption px-2 py-2 text-muted-foreground">
                Your chats with Orb will appear here.
              </li>
            )}
            {sessions.data?.map((session) => (
              <SidebarMenuItem key={session.id}>
                <SidebarMenuButton
                  isActive={search.assistantSession === session.id}
                  className="pl-6 font-normal text-sidebar-foreground data-active:font-medium"
                  title={session.title}
                  render={
                    <Link
                      to="/chat"
                      search={{
                        assistant: true,
                        assistantSession: session.id,
                      }}
                    />
                  }
                  onClick={() => setOpenMobile(false)}
                >
                  <span className="truncate">{session.title}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        )}
      </SidebarHierarchy>
      <SidebarGroup className="mt-auto">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              isActive={!!search.workflow}
              render={
                <Link to="/chat" search={{ assistant: true, workflow: true }} />
              }
              onClick={() => setOpenMobile(false)}
            >
              <span>Ticket drafts</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroup>
    </>
  );
}
