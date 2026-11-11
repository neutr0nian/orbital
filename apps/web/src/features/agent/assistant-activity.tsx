import { OrbitalLoader } from "@/components/loading";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { AssistantTurn } from "@teamspace/shared";
import { Check, ChevronDown, CircleAlert, Pause } from "lucide-react";
import { useEffect, useState } from "react";
/** Public progress events only; model reasoning is never surfaced or stored. */
export function AssistantActivity({
  turn,
  shared = false,
}: {
  turn: AssistantTurn;
  shared?: boolean;
}) {
  const running = turn.status === "running",
    failed = turn.status === "failed",
    waiting = turn.status === "awaiting_approval";
  const [open, setOpen] = useState(running);
  useEffect(() => {
    setOpen(running);
  }, [running]);
  if (!running && !turn.activity.length) return null;
  const label = running
    ? (turn.activity.at(-1) ?? "Thinking…")
    : failed
      ? "Request interrupted"
      : waiting
        ? "Ready for review"
        : turn.status === "cancelled"
          ? "Stopped"
          : `Activity · ${turn.activity.length} ${turn.activity.length === 1 ? "step" : "steps"}`;
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="max-w-2xl">
      <CollapsibleTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className="type-caption h-auto max-w-full justify-start gap-2 px-0 py-1 font-normal text-muted-foreground hover:bg-transparent"
          />
        }
      >
        {running ? (
          <OrbitalLoader className="size-3.5" label="Orb is working" />
        ) : failed ? (
          <CircleAlert className="size-3.5" />
        ) : waiting ? (
          <Pause className="size-3.5" />
        ) : (
          <Check className="size-3.5" />
        )}
        <span role={running ? "status" : undefined} className="truncate">
          {label}
        </span>
        <ChevronDown
          className={`size-3 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="my-2 ml-1.5 space-y-2 border-l pl-4">
          <ol className="space-y-2">
            {turn.activity.map((activity, index) => (
              <li
                key={index}
                className="type-caption flex items-start gap-2 text-muted-foreground"
              >
                {running && index === turn.activity.length - 1 ? (
                  <OrbitalLoader
                    className="mt-0.5 size-3 shrink-0"
                    label="In progress"
                  />
                ) : (
                  <Check className="mt-0.5 size-3 shrink-0" />
                )}
                <span>{activity}</span>
              </li>
            ))}
          </ol>
          {!shared && (
            <p className="type-caption text-muted-foreground">
              {turn.usage.inputTokens + turn.usage.outputTokens} tokens ·{" "}
              {turn.usage.requests} model requests
            </p>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
