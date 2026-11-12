import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { SidebarContent, SidebarHeader } from "@/components/ui/sidebar";
import { X } from "lucide-react";
import { type CSSProperties, type ReactNode, type RefObject } from "react";

type SidePanelProps = {
  id: string;
  title: string;
  titleIcon?: ReactNode;
  headerActions?: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  side?: "left" | "right";
  width?: string;
  topInset?: string;
  showTitle?: boolean;
  showHeader?: boolean;
  modal?: boolean;
  keepMounted?: boolean;
  initialFocus?: RefObject<HTMLElement | null>;
};
/** Floating modal panel sharing navigation's header and scrollable content. */
export function SidePanel({
  id,
  title,
  titleIcon,
  headerActions,
  open,
  onOpenChange,
  children,
  side = "right",
  width = "20rem",
  topInset = "0.5rem",
  showTitle = true,
  showHeader = true,
  modal = true,
  keepMounted = false,
  initialFocus,
}: SidePanelProps) {
  return (
    <Sheet
      open={open}
      modal={modal}
      onOpenChange={(next, details) => {
        if (!modal && details.reason === "outside-press") return;
        onOpenChange(next);
      }}
    >
      <SheetContent
        id={id}
        initialFocus={initialFocus}
        side={side}
        showCloseButton={false}
        showOverlay={modal}
        keepMounted={keepMounted}
        overlayClassName="bg-transparent supports-backdrop-filter:backdrop-blur-none"
        style={
          { "--panel-width": width, "--panel-top": topInset } as CSSProperties
        }
        className="gap-0 rounded-lg border bg-sidebar shadow-sm data-[side=right]:top-[var(--panel-top)] data-[side=right]:bottom-2 data-[side=right]:right-2 data-[side=right]:h-auto data-[side=right]:w-[min(var(--panel-width),calc(100vw-1rem))] data-[side=right]:sm:max-w-none data-[side=left]:inset-y-2 data-[side=left]:left-2 data-[side=left]:h-auto data-[side=left]:w-[min(var(--panel-width),calc(100vw-1rem))] data-[side=left]:sm:max-w-none"
      >
        {!showHeader && <SheetTitle className="sr-only">{title}</SheetTitle>}
        {showHeader && (
          <SidebarHeader className="h-14 shrink-0 flex-row items-center justify-between px-3">
            <SheetTitle
              className={
                showTitle ? "type-title flex items-center gap-2" : "sr-only"
              }
            >
              {titleIcon}
              {title}
            </SheetTitle>
            {headerActions}
            <Button
              variant="ghost"
              size="icon-sm"
              className={headerActions ? undefined : "ml-auto"}
              aria-label={`Close ${title.toLowerCase()} panel`}
              onClick={() => onOpenChange(false)}
            >
              <X />
            </Button>
          </SidebarHeader>
        )}
        <SidebarContent>{children}</SidebarContent>
      </SheetContent>
    </Sheet>
  );
}
