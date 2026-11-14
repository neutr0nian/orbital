import { Badge } from "@/components/ui/badge";
import { AccessGate, useAccess } from "@/features/access/access-gate";
import { FeedbackDialog } from "@/features/access/feedback-dialog";
import { GuestAccessBadge } from "@/features/access/guest-access-badge";
import {
  AssistantEntryProvider,
  AssistantShortcut,
} from "@/features/agent/assistant-entry";
import { AssistantPanel } from "@/features/agent/assistant-panel";
import { CallsProvider } from "@/features/calls/calls-provider";
import { useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, Outlet, useNavigate } from "@tanstack/react-router";
import { Keyboard, LogOut, Moon, Settings, Shield } from "lucide-react";
import { KeyboardShortcutsDialog } from "./keyboard-shortcuts-dialog";
import { useState } from "react";

import {
  SpaceRail,
  WorkspaceHeaderNavigation,
  WorkspaceSidebar,
} from "@/components/layout/space-navigation";
import { OrbitalLoader } from "@/components/loading";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ChatProvider } from "@/features/chat/chat-provider";
import { NotificationsProvider } from "@/features/notifications/notifications-provider";
import { authClient } from "@/lib/auth";
import { useTheme } from "@/lib/theme";

export default function AppShell() {
  const [dark, setDark] = useTheme();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const { data: session, isPending, error, refetch } = authClient.useSession();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  async function signOut() {
    setSigningOut(true);
    setLogoutError("");
    try {
      const result = await authClient.signOut();
      if (result.error) {
        setLogoutError("Couldn't log out. Please try again.");
        return;
      }
      cache.clear();
      await navigate({ to: "/login", replace: true });
    } catch {
      setLogoutError("Couldn't connect. Please try again.");
    } finally {
      setSigningOut(false);
    }
  }

  if (isPending)
    return (
      <main className="flex min-h-svh items-center justify-center">
        <OrbitalLoader className="size-9" label="Loading your workspace" />
      </main>
    );
  if (error)
    return (
      <main className="flex min-h-svh flex-col items-center justify-center gap-4">
        <p role="alert" className="type-body">
          Unable to load your session.
        </p>
        <Button variant="outline" onClick={() => void refetch()}>
          Try again
        </Button>
      </main>
    );
  if (!session) return <Navigate to="/welcome" replace />;
  return (
    <AccessGate>
      <ChatProvider>
        <NotificationsProvider>
          <CallsProvider>
            <AssistantEntryProvider>
              <TooltipProvider>
                <SidebarProvider>
                  <SpaceRail
                    footer={
                      <div className="flex flex-col items-center gap-2">
                        <FeedbackDialog />
                        <DropdownMenu>
                          <Tooltip>
                            <TooltipTrigger
                              render={<span className="inline-flex" />}
                            >
                              <DropdownMenuTrigger
                                render={
                                  <Button
                                    variant="ghost"
                                    className="size-10 p-1"
                                    aria-label={`Account menu for ${session.user.name}`}
                                  />
                                }
                              >
                                <ProfileAvatar
                                  name={session.user.name}
                                  image={session.user.image}
                                />
                              </DropdownMenuTrigger>
                            </TooltipTrigger>
                            <TooltipContent side="right">
                              {session.user.name}
                            </TooltipContent>
                          </Tooltip>
                          <DropdownMenuContent
                            side="right"
                            align="end"
                            className="min-w-48"
                          >
                            <DropdownMenuItem render={<Link to="/settings" />}>
                              <Settings />
                              Settings
                            </DropdownMenuItem>
                            <AdminMenuItem />
                            <DropdownMenuItem
                              onClick={() => setShortcutsOpen(true)}
                            >
                              <Keyboard />
                              Keyboard shortcuts
                            </DropdownMenuItem>
                            <DropdownMenuCheckboxItem
                              indicator="switch"
                              className="pr-10"
                              checked={dark}
                              onCheckedChange={setDark}
                            >
                              <Moon />
                              Dark mode
                            </DropdownMenuCheckboxItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              disabled={signingOut}
                              onClick={() => void signOut()}
                            >
                              <LogOut />
                              {signingOut ? "Logging out…" : "Log out"}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                        {logoutError && (
                          <p
                            role="alert"
                            className="type-caption text-destructive"
                          >
                            {logoutError}
                          </p>
                        )}
                      </div>
                    }
                  />
                  <WorkspaceSidebar />
                  <SidebarInset className="h-svh min-w-0 overflow-hidden md:pt-2">
                    <header className="grid h-14 shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,28rem)_minmax(0,1fr)]">
                      <div className="flex items-center gap-1">
                        <WorkspaceHeaderNavigation />
                      </div>
                      <div aria-hidden="true" />
                      <div className="flex items-center justify-end gap-2">
                        <Badge
                          variant="outline"
                          className="hidden sm:inline-flex"
                        >
                          Development
                        </Badge>

                        <GuestAccessBadge />
                        <AssistantShortcut />
                      </div>
                    </header>
                    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                      <Outlet />
                    </div>
                  </SidebarInset>
                  <AssistantPanel />
                  <KeyboardShortcutsDialog
                    open={shortcutsOpen}
                    onOpenChange={setShortcutsOpen}
                  />
                </SidebarProvider>
              </TooltipProvider>
            </AssistantEntryProvider>
          </CallsProvider>
        </NotificationsProvider>
      </ChatProvider>
    </AccessGate>
  );
}
function AdminMenuItem() {
  const { data } = useAccess();
  return data?.admin ? (
    <DropdownMenuItem render={<Link to="/admin" />}>
      <Shield />
      Administration
    </DropdownMenuItem>
  ) : null;
}
