import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, PanelLeft, Plus } from "lucide-react";
import { type ReactNode } from "react";

import { spaces } from "@/components/layout/app-spaces";
import { SidebarHierarchy } from "@/components/layout/sidebar-hierarchy";
import { OrbIcon } from "@/components/orb-icon";
import { ProfileAvatar } from "@/components/profile-avatar";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "@/components/ui/sidebar";

import { Person } from "./demo-elements";

type DemoSpace = "home" | "pages" | "orb" | "calls" | "sprints";
const demoViews: Record<string, { space: DemoSpace; active: string }> = {
  Pages: { space: "pages", active: "Onboarding brief" },
  Conversations: { space: "home", active: "Launch crew" },
  Orb: { space: "orb", active: "Plan the onboarding sprint" },
  Calls: { space: "calls", active: "All calls" },
  Sprints: { space: "sprints", active: "Board" },
  Find: { space: "home", active: "Overview" },
  "Stay informed": { space: "home", active: "Overview" },
};
const demoSections: Record<DemoSpace, { label: string; items: string[] }[]> = {
  pages: [
    { label: "All pages", items: ["Onboarding brief", "Launch checklist"] },
  ],
  orb: [
    {
      label: "Chats",
      items: ["Plan the onboarding sprint", "Review next steps"],
    },
  ],
  calls: [{ label: "Calls", items: ["All calls", "Scheduled", "Missed"] }],
  sprints: [
    {
      label: "Sprints",
      items: ["Board", "Backlog", "Tickets", "Sprints", "Fix versions"],
    },
  ],
  home: [
    { label: "", items: ["Overview"] },
    { label: "Favorites", items: ["Launch crew"] },
    { label: "Teams", items: ["Launch crew", "Product team"] },
    { label: "Chats", items: ["Alex"] },
  ],
};

export function DemoAppFrame({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  const { space, active } = demoViews[name] ?? demoViews.Find;
  const title = spaces.find((item) => item.id === space)!.name;
  const sections = demoSections[space];
  return (
    <div className="demo-app-frame">
      <div className="demo-space-rail">
        {spaces.map(({ id, icon: Icon }) => (
          <span key={id} data-active={id === space}>
            <Icon />
          </span>
        ))}
        <div className="demo-rail-profile">
          <Person name="Maya" />
        </div>
      </div>
      <aside className="demo-context-sidebar">
        <div className="demo-sidebar-title">
          <strong>{title}</strong>
          <PanelLeft />
        </div>
        {space === "orb" && <div className="demo-sidebar-new">+ New chat</div>}
        <SidebarProvider className="min-h-0 block" defaultOpen>
          {sections.map((section) => {
            const menu = (
              <SidebarMenu>
                {section.items.map((item) => (
                  <SidebarMenuItem key={item}>
                    <SidebarMenuButton
                      className={`${section.label ? "pl-6 pr-8" : ""} font-normal text-sidebar-foreground data-active:font-medium`}
                      isActive={
                        item === active && !(section.label === "Favorites")
                      }
                    >
                      {space === "home" && section.label === "Chats" && (
                        <ProfileAvatar
                          name={item}
                          image="/avatars/planet.svg"
                          size="sm"
                        />
                      )}
                      <span className="min-w-0 flex-1 truncate">{item}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            );
            return section.label ? (
              <SidebarHierarchy
                key={section.label}
                label={section.label}
                action={
                  space === "home" &&
                  ["Teams", "Chats"].includes(section.label) ? (
                    <Button variant="ghost" size="icon-sm">
                      <Plus />
                    </Button>
                  ) : undefined
                }
              >
                {menu}
              </SidebarHierarchy>
            ) : (
              <div className="p-2" key={section.label}>
                {menu}
              </div>
            );
          })}
        </SidebarProvider>
      </aside>
      <div className="demo-app-main">
        <div className="demo-shell-topbar">
          <div className="demo-history-arrows">
            <ChevronLeft />
            <ChevronRight />
          </div>
          <div className="demo-shell-search">
            <OrbIcon />
            <span>Search anything or ask Orb</span>
            <kbd>⌘K</kbd>
          </div>
          <OrbIcon className="demo-shell-orb" />
        </div>
        <div className="demo-app-canvas">{children}</div>
      </div>
    </div>
  );
}
