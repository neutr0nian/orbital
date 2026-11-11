import { Button } from "@/components/ui/button";
import { useContext, useState } from "react";

import { OrbAvatar } from "@/components/orb-icon";
import { Input } from "@/components/ui/input";
import { AssistantActivity } from "@/features/agent/assistant-activity";
import { ChatHeader, ChatMessageLayout } from "@/features/chat/chat-layout";
import type { AssistantTurn } from "@teamspace/shared";

import { PreviewStep } from "./demo-context";
import { DemoComposer, Person } from "./demo-elements";

export function OrbPreview() {
  const step = useContext(PreviewStep);
  const frame = step ?? 5;
  const [approved, setApproved] = useState(false);
  const [draft, setDraft] = useState("");
  const tasks = [
    "Reading the onboarding brief",
    "Reading the Team conversation",
    "Checking sprint and assignee access",
    "Drafting your ticket",
  ];
  const turn: AssistantTurn = {
    id: "demo-turn",
    sessionId: "demo",
    userId: "demo",
    prompt: "",
    answer: "",
    actions: [],
    status: frame < 4 ? "running" : "awaiting_approval",
    activity: tasks.slice(0, Math.min(frame + 1, 4)),
    usage: { inputTokens: 0, outputTokens: 0, requests: 0 },
    createdAt: "2026-11-09T10:30:00Z",
  };
  return (
    <div className="showcase-window showcase-orb-preview demo-product-chat">
      <ChatHeader
        titleAs="h4"
        title="Orb"
        avatar={<OrbAvatar />}
        subtitle={
          <p className="type-caption text-muted-foreground">Assistant</p>
        }
      />
      <div
        className="demo-product-history"
        aria-live={step === null ? "polite" : "off"}
      >
        <ChatMessageLayout
          name="Maya"
          own
          avatar={<Person name="Maya" />}
          metadata={
            <span className="type-caption text-muted-foreground">10:30</span>
          }
        >
          <p className="type-body">
            Turn this discussion into a ticket for our onboarding sprint.
          </p>
        </ChatMessageLayout>
        <ChatMessageLayout
          name="Orb"
          avatar={<OrbAvatar />}
          metadata={
            <span className="type-caption text-muted-foreground">10:30</span>
          }
        >
          <AssistantActivity turn={turn} shared />
          <div className="demo-agent-output" data-visible={frame >= 4}>
            <p className="type-body mb-3">
              I’ve drafted the checklist ticket using the brief and Team
              discussion. Ready for your review.
            </p>
            <div className="space-y-3 rounded-lg border bg-card p-3">
              <header className="flex flex-wrap justify-between gap-2">
                <h4 className="type-label">Create ticket</h4>
                <span className="type-caption text-muted-foreground">
                  {approved || frame >= 7 ? "Completed" : "Needs your approval"}
                </span>
              </header>
              <p className="type-caption text-muted-foreground">
                Team: Launch crew · Sprint 04
              </p>
              <Input
                aria-label="Demo proposed ticket title"
                defaultValue="Build the first-project checklist"
              />
              <p className="type-body">Keep skipped tasks available on Home.</p>
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setApproved(false)}
                >
                  Decline
                </Button>
                <Button size="sm" onClick={() => setApproved(!approved)}>
                  {approved || frame >= 7 ? "Created · Reset" : "Approve"}
                </Button>
              </div>
            </div>
          </div>
        </ChatMessageLayout>
      </div>
      <DemoComposer
        placeholder="Message Orb…"
        value={draft}
        onChange={setDraft}
        onSend={() => setDraft("")}
      />
    </div>
  );
}
