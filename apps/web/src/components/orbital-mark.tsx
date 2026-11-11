import { cn } from "@/lib/utils";
import { Orbit } from "lucide-react";
import type { SVGProps } from "react";

/** Shared brand mark for the landing page and loading states. */
export function OrbitalMark({
  animated = false,
  className,
  ...props
}: SVGProps<SVGSVGElement> & { animated?: boolean }) {
  return (
    <Orbit
      aria-hidden="true"
      {...props}
      className={cn(
        animated && "motion-safe:animate-[spin_2s_linear_infinite]",
        className,
      )}
    />
  );
}
