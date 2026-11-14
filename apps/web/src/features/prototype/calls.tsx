import { DemoCalendar } from "./calendar";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Mic,
  MicOff,
  Monitor,
  Phone,
  MessageSquare,
  PhoneOff,
  UserPlus,
} from "lucide-react";
import { useState } from "react";
import { id, today } from "./model";
import { useDemo } from "./store";
export default function DemoCalls({
  calendar = false,
  active,
  setActive,
  onMessage,
}: {
  calendar?: boolean;
  active: boolean;
  setActive: (active: boolean) => void;
  onMessage?: () => void;
}) {
  const { data, setData } = useDemo();
  const [date, setDate] = useState(today);
  const [incoming, setIncoming] = useState(false);
  const [missed, setMissed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [invited, setInvited] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [filter, setFilter] = useState("All calls");
  const [ended, setEnded] = useState(false);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="type-page-title">{calendar ? "Calendar" : "Calls"}</h1>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setScheduling(!scheduling)}>
            Schedule call
          </Button>
          <Button
            onClick={() => {
              setEnded(false);
              setActive(true);
            }}
          >
            New call
          </Button>
        </div>
      </div>
      {!active && calendar && (
        <DemoCalendar
          onChoose={(value) => {
            setDate(value);
            setScheduling(true);
          }}
        />
      )}
      {!calendar && !active && (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => setIncoming(true)}>
            Preview incoming call
          </Button>
          <span className="type-caption text-muted-foreground">
            Test the call invitation flow
          </span>
        </div>
      )}
      {incoming && (
        <section
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-lg border p-4"
        >
          <ProfileAvatar {...data.people[1]} />
          <p className="flex-1">Alex Morgan is calling · simulated</p>
          <Button
            onClick={() => {
              setIncoming(false);
              setActive(true);
            }}
          >
            Accept
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              setIncoming(false);
              setMissed(true);
            }}
          >
            Decline
          </Button>
        </section>
      )}
      {scheduling && (
        <form
          className="grid gap-4 rounded-lg border p-4 sm:grid-cols-3"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            setData((current) => ({
              ...current,
              events: [
                ...current.events,
                {
                  id: id(),
                  title: String(form.get("title")),
                  date: String(form.get("date")),
                  time: String(form.get("time")),
                },
              ],
            }));
            setScheduling(false);
          }}
        >
          <Field>
            <FieldLabel htmlFor="event-title">Meeting title</FieldLabel>
            <Input
              id="event-title"
              name="title"
              required
              defaultValue="Launch crew review"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="event-date">Date</FieldLabel>
            <Input
              id="event-date"
              name="date"
              type="date"
              required
              defaultValue={date}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="event-time">Time</FieldLabel>
            <Input
              id="event-time"
              name="time"
              type="time"
              required
              defaultValue="14:00"
            />
          </Field>
          <Button type="submit" className="w-fit">
            Save meeting
          </Button>
        </form>
      )}
      {active ? (
        <section className="flex min-h-96 flex-1 flex-col rounded-lg border p-5">
          <div className="flex justify-between">
            <h2 className="type-section-title">Onboarding review</h2>
            <span className="type-caption text-muted-foreground">
              Simulated call · no microphone or screen captured
            </span>
          </div>
          {sharing && (
            <div className="my-5 rounded-lg border bg-muted p-6">
              <h3>Screen sharing preview</h3>
              <p className="text-muted-foreground">
                Maya is presenting the onboarding checklist.
              </p>
              <div className="mt-4 space-y-3 rounded-lg border bg-background p-4">
                <p>✓ Create a project</p>
                <p>✓ Invite your team</p>
                <p>Review skipped tasks on Home</p>
              </div>
            </div>
          )}
          <div className="flex flex-1 flex-wrap items-center justify-center gap-10">
            {data.people.slice(0, invited ? 3 : 2).map((person) => (
              <div key={person.id} className="grid justify-items-center gap-3">
                <ProfileAvatar {...person} size="lg" />
                <span>{person.name}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <Button
              variant="outline"
              aria-pressed={muted}
              onClick={() => setMuted(!muted)}
            >
              {muted ? <MicOff /> : <Mic />}
              {muted ? "Unmute" : "Mute"}
            </Button>
            <Button
              variant="outline"
              aria-pressed={sharing}
              onClick={() => setSharing(!sharing)}
            >
              <Monitor />
              {sharing ? "Stop preview" : "Share screen preview"}
            </Button>
            <Button
              variant="outline"
              onClick={() => setInvited(true)}
              disabled={invited}
            >
              <UserPlus />
              Add Sam
            </Button>
            <Button
              onClick={() => {
                setActive(false);
                setEnded(true);
                setSharing(false);
              }}
            >
              <PhoneOff />
              Leave
            </Button>
          </div>
        </section>
      ) : (
        <>
          <p className="type-caption text-muted-foreground">
            Calls, screen sharing and reminders are simulated. No invitations
            are sent.
          </p>
          {!calendar && (
            <div className="flex gap-2">
              {["All calls", "Scheduled", "Missed"].map((value) => (
                <Button
                  key={value}
                  variant={filter === value ? "secondary" : "ghost"}
                  onClick={() => setFilter(value)}
                >
                  {value}
                </Button>
              ))}
            </div>
          )}
          {filter === "Missed" ? (
            <p>
              {missed
                ? "Missed call from Alex Morgan · Just now"
                : "No missed calls in this demo."}
            </p>
          ) : !calendar ? (
            <div className="overflow-x-auto rounded-lg border">
              <Table className="min-w-[640px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Call</TableHead>
                    <TableHead>People</TableHead>
                    <TableHead>Time</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.events.map((event) => (
                    <TableRow key={event.id}>
                      <TableCell className="type-label">
                        {event.title}
                      </TableCell>
                      <TableCell>
                        <div className="flex -space-x-1">
                          {data.people.slice(0, 2).map((person) => (
                            <ProfileAvatar
                              key={person.id}
                              {...person}
                              showNameOnHover
                              size="sm"
                            />
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {new Date(`${event.date}T${event.time}`).toLocaleString(
                          undefined,
                          { dateStyle: "medium", timeStyle: "short" },
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">Scheduled</Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Call ${event.title}`}
                            title="Join call"
                            onClick={() => {
                              setEnded(false);
                              setActive(true);
                            }}
                          >
                            <Phone />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Message participants of ${event.title}`}
                            title="Message participants"
                            disabled={!onMessage}
                            onClick={onMessage}
                          >
                            <MessageSquare />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {!data.events.length && (
                <p className="type-body p-8 text-center text-muted-foreground">
                  No scheduled calls.
                </p>
              )}
              {ended && (
                <p
                  role="status"
                  className="type-caption border-t p-3 text-muted-foreground"
                >
                  Call ended. Your microphone was never accessed.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {data.events.map((event) => (
                <article
                  key={event.id}
                  className="flex flex-wrap items-center gap-4 rounded-lg border p-4"
                >
                  <div className="min-w-0 flex-1">
                    <h2 className="type-label">{event.title}</h2>
                    <p className="type-caption text-muted-foreground">
                      {event.date} · {event.time}
                    </p>
                  </div>
                  <div className="flex -space-x-1">
                    {data.people.slice(0, 2).map((person) => (
                      <ProfileAvatar
                        key={person.id}
                        {...person}
                        showNameOnHover
                      />
                    ))}
                  </div>
                  <Button variant="outline" onClick={() => setActive(true)}>
                    Join demo call
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() =>
                      setData((current) => ({
                        ...current,
                        events: current.events.filter(
                          (item) => item.id !== event.id,
                        ),
                      }))
                    }
                  >
                    Cancel meeting
                  </Button>
                </article>
              ))}
              {ended && (
                <p role="status" className="text-muted-foreground">
                  Call ended. Your microphone was never accessed.
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
