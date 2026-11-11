import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  CalendarDays,
  Mic,
  MicOff,
  MonitorUp,
  Phone,
  PhoneOff,
  UserPlus,
} from "lucide-react";
import { useContext } from "react";

import { ProfileAvatar } from "@/components/profile-avatar";

import { PreviewStep } from "./demo-context";

export function CallsPreview() {
  const frame = useContext(PreviewStep);
  const step = frame ?? 0;
  const connected = step >= 2;
  const sharing = step >= 4;
  const muted = step >= 6;
  return (
    <div className="showcase-window demo-call-preview">
      <div className="showcase-window-bar">
        <Phone className="size-4" />
        <strong>Onboarding review</strong>
        <Badge variant="outline">{connected ? "Connected" : "Scheduled"}</Badge>
      </div>
      <div className="demo-call-body">
        <div className="demo-call-status">
          <CalendarDays className="size-4" />
          <span>
            {connected
              ? "Voice call · 3 people connected"
              : "Today · 11:00 AM · Launch crew"}
          </span>
        </div>
        {sharing ? (
          <div className="demo-shared-screen">
            <div className="flex items-center gap-2 border-b p-3 type-caption">
              <MonitorUp className="size-4" />
              Maya’s screen
            </div>
            <div className="space-y-3 p-5">
              <h4 className="type-title">Onboarding brief</h4>
              <p className="type-body text-muted-foreground">
                A better first five minutes.
              </p>
              <div className="grid grid-cols-3 gap-2">
                {["Planned", "In progress", "Review"].map((status, i) => (
                  <div key={status} className="rounded-md border p-2 space-y-3">
                    <p className="type-caption text-muted-foreground">
                      {status}
                    </p>
                    <div className="rounded border bg-background p-2 type-caption">
                      {["Welcome flow", "First project", "Checklist"][i]}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="demo-call-people">
            {[
              { name: "Maya", image: "rocket" },
              { name: "Alex", image: "planet" },
              { name: "Sam", image: "comet" },
            ].map((person, i) => (
              <div
                key={person.name}
                className="flex flex-col items-center gap-2"
              >
                <div
                  className={`rounded-full p-1 ${connected && i === step % 3 ? "ring-2 ring-ring" : ""}`}
                >
                  <ProfileAvatar
                    name={person.name}
                    image={`/avatars/${person.image}.svg`}
                  />
                </div>
                <span className="type-caption">{person.name}</span>
              </div>
            ))}
          </div>
        )}
        <p className="type-caption text-muted-foreground" aria-live="off">
          {sharing
            ? "Walk through the work together."
            : connected
              ? "You’re in. Keep the conversation going."
              : "A quick review, with the right people."}
        </p>
      </div>
      <div className="demo-call-controls">
        <Button variant="ghost" size="icon-sm" aria-label="Mute microphone">
          {muted ? <MicOff /> : <Mic />}
        </Button>
        <Button
          variant={sharing ? "secondary" : "ghost"}
          size="icon-sm"
          aria-label="Share screen"
        >
          <MonitorUp />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Add people">
          <UserPlus />
        </Button>
        <Button variant="outline" size="sm">
          <PhoneOff />
          Leave
        </Button>
      </div>
    </div>
  );
}
