import { Button } from "@/components/ui/button";
import { ArrowRight, Check, FileText, Users } from "lucide-react";
import { useContext, useState } from "react";

import { OrbAvatar } from "@/components/orb-icon";
import { ChatHeader, ChatMessageLayout } from "@/features/chat/chat-layout";

import { PreviewStep } from "./demo-context";
import { DemoComposer, Person, useTypedText } from "./demo-elements";

export function ConversationsPreview() {
  const step = useContext(PreviewStep);
  const [manualThread, setThread] = useState(false);
  const [draft, setDraft] = useState("");
  const [sent, setSent] = useState(false);
  const [resource, setResource] = useState("Onboarding brief");
  const slash = useTypedText(
    "/onboarding",
    step !== null && step < 2,
    step !== null && step >= 2,
  );
  const mention = useTypedText(
    "@Orb summarize the next steps",
    step !== null && step >= 4 && step < 7,
    step !== null && step >= 7,
  );
  const thread = step === null ? manualThread : step >= 7;
  const picker = step !== null ? step >= 1 && step <= 3 : draft.startsWith("/");
  const value =
    step === null ? draft : step < 4 ? slash : `${resource} ${mention}`;
  return (
    <div className="showcase-window showcase-chat-preview demo-product-chat">
      <ChatHeader
        titleAs="h4"
        title="Launch crew"
        avatar={<Users className="size-6" />}
        subtitle={<p className="type-caption text-muted-foreground">Team</p>}
      />
      <div
        className="demo-product-history"
        aria-live={step === null ? "polite" : "off"}
      >
        <ChatMessageLayout
          name="Maya"
          avatar={<Person name="Maya" />}
          metadata={
            <span className="type-caption text-muted-foreground">10:24</span>
          }
        >
          <p className="type-body">
            The brief is ready. Here’s the context for our onboarding review.
          </p>
          <span className="showcase-resource">
            <FileText />
            Onboarding brief
          </span>
        </ChatMessageLayout>
        <ChatMessageLayout
          name="Alex"
          avatar={<Person name="Alex" />}
          metadata={
            <span className="type-caption text-muted-foreground">10:26</span>
          }
        >
          <p className="type-body">
            Let’s connect the ticket and ask Orb for the next steps.
          </p>
          <span className="showcase-resource">
            <Check />
            ORB-024 · First-project checklist
          </span>
        </ChatMessageLayout>
        <div
          className="demo-thread-slot"
          data-visible={thread || sent}
          aria-hidden={!thread && !sent}
        >
          <ChatMessageLayout name="Alex" avatar={<Person name="Alex" />}>
            <p className="type-body">
              <span className="demo-mention">@Orb</span> summarize the next
              steps from this brief.
            </p>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setThread(!manualThread)}
            >
              Open thread
              <ArrowRight />
            </Button>
          </ChatMessageLayout>
        </div>
        {manualThread && (
          <ChatMessageLayout name="Orb" avatar={<OrbAvatar />} className="ml-8">
            <p className="type-body">
              Build the checklist, keep skipped tasks on Home, then review with
              the Team.
            </p>
          </ChatMessageLayout>
        )}
      </div>
      <div className="relative mt-auto">
        <div className="demo-command-slot" data-visible={picker}>
          <span className="showcase-small-label">PAGES & TICKETS</span>
          {[
            {
              icon: FileText,
              title: "Onboarding brief",
              detail: "Page · Launch crew",
            },
            {
              icon: Check,
              title: "ORB-024 · First-project checklist",
              detail: "Ticket · Sprint 04",
            },
          ].map((item) => (
            <button
              key={item.title}
              onClick={() => {
                setResource(item.title);
                setDraft(`${item.title} @Orb `);
              }}
            >
              <item.icon />
              <span>
                {item.title}
                <small>{item.detail}</small>
              </span>
            </button>
          ))}
        </div>
        <DemoComposer
          value={value}
          onChange={setDraft}
          onSend={() => {
            setSent(true);
            setDraft("");
          }}
        />
      </div>
    </div>
  );
}
