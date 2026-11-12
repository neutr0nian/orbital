import { useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  FileText,
  Square,
  SquareTerminal,
} from "lucide-react";
import { OrbitalLoader } from "@/components/loading";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { RunStep } from "./types";

/** Visible tool activity and concise summaries, never hidden model reasoning. */
export function RunActivity({
  steps,
  completed = steps.length,
  running = false,
  stopped = false,
}: {
  steps: RunStep[];
  completed?: number;
  running?: boolean;
  stopped?: boolean;
}) {
  const [open, setOpen] = useState(running);
  useEffect(() => setOpen(running), [running]);
  const label = stopped
    ? "Run stopped"
    : running
      ? (steps[Math.min(completed, steps.length - 1)]?.title ?? "Preparing…")
      : `Completed ${steps.length} ${steps.length === 1 ? "step" : "steps"}`;
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="orb-run-trace">
      <CollapsibleTrigger
        render={
          <Button
            variant="ghost"
            className="h-auto w-full justify-start px-3 py-2 text-muted-foreground hover:bg-transparent"
          />
        }
      >
        {running ? (
          <OrbitalLoader className="size-4" label="Orb is working" />
        ) : stopped ? (
          <Square className="size-4" />
        ) : (
          <Check className="size-4" />
        )}
        <span
          className="min-w-0 flex-1 truncate text-left"
          role={running ? "status" : undefined}
        >
          {label}
        </span>
        <span className="type-caption">
          {running ? `${completed}/${steps.length}` : "Activity"}
        </span>
        <ChevronDown className={`size-3.5 ${open ? "rotate-180" : ""}`} />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ol className="orb-run-steps">
          {steps.map((step, index) => {
            const done = index < completed,
              current = running && index === completed;
            return (
              <li
                key={step.title}
                className={!done && !current ? "is-pending" : ""}
              >
                <span className="orb-step-dot">
                  {current ? (
                    <OrbitalLoader className="size-3" />
                  ) : done ? (
                    <Check className="size-3" />
                  ) : (
                    <span className="size-1 rounded-full bg-muted-foreground" />
                  )}
                </span>
                <details open={current}>
                  <summary>
                    <span className="type-label">{step.title}</span>
                    <span className="orb-tool-label">
                      <SquareTerminal className="size-3" />
                      {step.tool}
                    </span>
                  </summary>
                  <p className="type-caption mt-2 leading-relaxed text-muted-foreground">
                    {step.detail}
                  </p>
                </details>
                {step.source && done && (
                  <span className="orb-source-chip">
                    <FileText className="size-3" />
                    {step.source}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </CollapsibleContent>
    </Collapsible>
  );
}
