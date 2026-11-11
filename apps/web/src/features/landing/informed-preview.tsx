import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Check, CheckCheck } from "lucide-react";
import { useContext, useState } from "react";

import { PreviewStep } from "./demo-context";
import { Person } from "./demo-elements";

export function InformedPreview() {
  const [manualView, setView] = useState<"today" | "week">("today");
  const step = useContext(PreviewStep);
  const view = manualView;
  const updated = step !== null && step >= 3;
  return (
    <div className="showcase-window showcase-home-preview">
      <div className="showcase-window-bar">
        <span>Good morning, Maya.</span>
        <div className="flex gap-1">
          <Button
            size="sm"
            variant={view === "today" ? "secondary" : "ghost"}
            onClick={() => setView("today")}
          >
            Today
          </Button>
          <Button
            size="sm"
            variant={view === "week" ? "secondary" : "ghost"}
            onClick={() => setView("week")}
          >
            This week
          </Button>
        </div>
      </div>
      <div className="showcase-home-body">
        <div className="showcase-stats">
          <div>
            <span>My open tickets</span>
            <strong>4</strong>
          </div>
          <div>
            <span>Awaiting review</span>
            <strong>{updated ? 1 : 2}</strong>
          </div>
        </div>
        <p className="showcase-small-label">
          {view === "today" ? "YOUR NEXT STEPS" : "COMING UP"}
        </p>
        <div className="showcase-agenda">
          <span className="showcase-agenda-time">
            {view === "today" ? "11:00" : "FRI"}
          </span>
          <div>
            <strong>
              {view === "today" ? "Onboarding review" : "Sprint 04 ends"}
            </strong>
            <p>
              {view === "today"
                ? "Voice call · Launch crew"
                : "Review the checklist before the sprint closes"}
            </p>
          </div>
        </div>
        <div className="showcase-agenda">
          <Check className="size-4" />
          <div>
            <strong>
              {view === "today" ? "First-project checklist" : "Fix version 0.4"}
            </strong>
            <p>
              {view === "today"
                ? updated
                  ? "ORB-024 · Approved by Alex"
                  : "ORB-024 · Ready for your review"
                : "Target release · Friday"}
            </p>
          </div>
          <Badge variant="outline">
            {view === "today" ? (updated ? "Done" : "Review") : "Upcoming"}
          </Badge>
        </div>
        <div
          className="demo-notification"
          data-visible={step === null || step >= 1}
          aria-live={step === null ? "polite" : "off"}
        >
          <Person name="Alex" />
          <div>
            <strong>
              {updated
                ? "Alex completed the checklist"
                : "Alex requested your review"}
            </strong>
            <p>
              {updated
                ? "ORB-024 moved from Review to Done"
                : "First-project checklist · Launch crew"}
            </p>
            <small>Just now · Demo update</small>
          </div>
          <CheckCheck />
        </div>
      </div>
    </div>
  );
}
