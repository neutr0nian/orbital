import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenuButton,
} from "@/components/ui/sidebar";
import { ChevronRight } from "lucide-react";
import { useState, type ReactElement, type ReactNode } from "react";
/** Shared navigation hierarchy with a stable disclosure control. */
export function SidebarHierarchy({
  label,
  children,
  action,
  render,
  isActive = false,
  open: controlledOpen,
  onOpenChange,
  onNavigate,
}: {
  label: string;
  children: ReactNode;
  action?: ReactNode;
  render?: ReactElement;
  isActive?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onNavigate?: () => void;
}) {
  const [localOpen, setLocalOpen] = useState(true),
    open = controlledOpen ?? localOpen;
  function change(value: boolean) {
    setLocalOpen(value);
    onOpenChange?.(value);
  }
  const icon = (
    <ChevronRight
      aria-hidden="true"
      className={`size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/hierarchy:opacity-100 group-focus-within/hierarchy:opacity-100 [@media(hover:none)]:opacity-100 motion-reduce:transition-none ${open ? "rotate-90" : ""}`}
    />
  );
  return (
    <Collapsible open={open} onOpenChange={change}>
      <SidebarGroup className="shrink-0">
        <div className="group/hierarchy relative mb-1">
          {render ? (
            <div
              className={`flex min-w-0 items-center rounded-md ${isActive ? "bg-sidebar-accent" : ""} ${action ? "pr-10" : ""}`}
            >
              <SidebarMenuButton
                className="type-label w-auto min-w-0 max-w-[calc(100%-2rem)] pr-0"
                render={render}
                isActive={isActive}
                onClick={onNavigate}
              >
                <span className="truncate">{label}</span>
              </SidebarMenuButton>
              <CollapsibleTrigger
                className="flex size-6 shrink-0 items-center justify-center rounded-md outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={`${open ? "Collapse" : "Expand"} ${label}`}
              >
                {icon}
              </CollapsibleTrigger>
            </div>
          ) : (
            <SidebarMenuButton
              className={`gap-1 text-[13px] font-medium text-sidebar-foreground/70 ${action ? "pr-10" : ""}`}
              render={<CollapsibleTrigger />}
            >
              <span className="truncate">{label}</span>
              {icon}
            </SidebarMenuButton>
          )}
          {action && (
            <div className="absolute top-0 right-0 flex h-8 items-center [&_button]:text-muted-foreground">
              {action}
            </div>
          )}
        </div>
        <CollapsibleContent>
          <SidebarGroupContent>{children}</SidebarGroupContent>
        </CollapsibleContent>
      </SidebarGroup>
    </Collapsible>
  );
}
