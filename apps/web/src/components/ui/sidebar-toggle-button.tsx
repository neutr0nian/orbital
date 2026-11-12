import type { ComponentProps } from "react";
import { PanelLeftIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Shared sidebar control; each shell supplies its own state and toggle behavior. */
export function SidebarToggleButton(props: ComponentProps<typeof Button>) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Toggle Sidebar"
      {...props}
    >
      <PanelLeftIcon aria-hidden="true" />
    </Button>
  );
}
