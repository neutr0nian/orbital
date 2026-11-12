import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { ComponentType, SVGProps } from "react";

export const spaceRailClassName =
  "flex w-14 flex-col items-center gap-2 border-r bg-background px-1 py-2";

export function SpaceRailItem({
  icon: Icon,
  label,
  active,
  disabled,
  tooltip = label,
  onClick,
}: {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  label: string;
  active: boolean;
  disabled?: boolean;
  tooltip?: string;
  onClick: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={label}
            aria-current={active ? "page" : undefined}
            disabled={disabled}
            onClick={onClick}
            className={`size-10 cursor-pointer ${active ? "bg-accent text-accent-foreground" : "text-muted-foreground"}`}
          />
        }
      >
        <Icon className="size-5" aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={8}>
        {tooltip}
      </TooltipContent>
    </Tooltip>
  );
}
