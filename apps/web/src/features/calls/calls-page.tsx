import { SidePanel } from "@/components/layout/side-panel";
import { LoadingSkeleton, OrbitalLoader } from "@/components/loading";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { callApi } from "@/features/calls/api";
import { api as chatApi } from "@/features/chat/api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import type { VoiceCall } from "@teamspace/shared";
import {
  CalendarClock,
  MessageSquare,
  Phone,
  PhoneOff,
  UserPlus,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useCalls } from "./calls-provider";
const format = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
export default function CallsPage() {
  const { list, openComposer, join, joining, active, act } = useCalls();
  const search = useSearch({ strict: false });
  const navigate = useNavigate();
  const [ending, setEnding] = useState<string | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const uid = list.data?.userId;
  const cache = useQueryClient(),
    [messageCall, setMessageCall] = useState<VoiceCall | null>(null);
  const direct = useMutation({
    mutationFn: (email: string) =>
      chatApi<{ id: string }>("/direct", "POST", { email }),
    onSuccess: async ({ id }) => {
      setMessageCall(null);
      await cache.invalidateQueries({ queryKey: ["chat", "conversations"] });
      await navigate({ to: "/chat", search: { conversation: id } });
    },
  });
  function message(call: VoiceCall) {
    if (call.conversationId) {
      void navigate({
        to: "/chat",
        search: { conversation: call.conversationId },
      });
      return;
    }
    const others = call.participants.filter((p) => p.id !== uid);
    if (others.length === 1 && others[0].email) direct.mutate(others[0].email);
    else setMessageCall(call);
  }
  function callAgain(call: VoiceCall) {
    if (["active", "ringing"].includes(call.status)) {
      void join(call.id);
      return;
    }
    openComposer({
      conversationId: call.conversationId ?? undefined,
      title: call.title,
      people: call.conversationId
        ? undefined
        : call.participants
            .filter((p) => p.id !== uid)
            .map((p) => ({ ...p, email: p.email ?? "" })),
    });
  }

  const items = (list.data?.items ?? []).filter((c) =>
    search.view === "scheduled"
      ? !!c.startsAt && ["scheduled", "active"].includes(c.status)
      : search.view === "missed"
        ? c.participants.some((p) => p.id === uid && p.state === "missed")
        : true,
  );
  const selected = list.data?.items.find((c) => c.id === search.call);
  useEffect(() => {
    if (selected)
      void callApi(`/${selected.id}/read`, "POST", {}).catch(() => {});
  }, [selected?.id]);
  const me = selected?.participants.find((p) => p.id === uid);
  const joinable =
    selected &&
    !["ended", "cancelled"].includes(selected.status) &&
    (!selected.startsAt ||
      new Date(selected.startsAt).getTime() <= Date.now() + 600000);
  return (
    <div className="space-y-6 overflow-y-auto p-6 pb-28">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="type-page-title">
          {search.view === "scheduled"
            ? "Scheduled calls"
            : search.view === "missed"
              ? "Missed calls"
              : "Calls"}
        </h1>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => openComposer({ schedule: true })}
          >
            <CalendarClock />
            Schedule call
          </Button>
          <Button
            disabled={list.data?.configured === false}
            onClick={() => openComposer()}
          >
            <Phone />
            New call
          </Button>
        </div>
      </div>
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label="Filter calls"
      >
        {[
          { label: "All calls", view: undefined },
          { label: "Scheduled", view: "scheduled" as const },
          { label: "Missed", view: "missed" as const },
        ].map((filter) => (
          <Button
            key={filter.label}
            size="sm"
            variant={search.view === filter.view ? "secondary" : "ghost"}
            aria-pressed={search.view === filter.view}
            onClick={() =>
              void navigate({ to: "/calls", search: { view: filter.view } })
            }
          >
            {filter.label}
          </Button>
        ))}
      </div>
      {list.data?.configured === false && (
        <p role="status" className="type-body text-muted-foreground">
          Voice transport is unavailable. You can schedule calls; joining will
          be available when the server is configured.
        </p>
      )}
      {list.isPending ? (
        <LoadingSkeleton variant="table" label="Loading calls" />
      ) : list.isError ? (
        <div role="alert" className="space-y-2">
          <p>Unable to load calls.</p>
          <Button variant="outline" onClick={() => void list.refetch()}>
            Retry
          </Button>
        </div>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                {["Call", "People", "Time", "Status", "Actions"].map((t) => (
                  <TableHead
                    key={t}
                    className={t === "Actions" ? "w-24 text-right" : undefined}
                  >
                    {t}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((call) => (
                <TableRow key={call.id}>
                  <TableCell>
                    <button
                      className="type-label text-left hover:underline"
                      onClick={() =>
                        void navigate({
                          to: "/calls",
                          search: { view: search.view, call: call.id },
                        })
                      }
                    >
                      {call.title}
                    </button>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center -space-x-1">
                      {call.participants.map((person) => (
                        <ProfileAvatar
                          key={person.id}
                          name={person.name}
                          image={person.image}
                          size="sm"
                          showNameOnHover
                        />
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {format(call.startsAt ?? call.createdAt)}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="capitalize">
                      {call.status}
                    </Badge>
                    {call.participants.some(
                      (p) => p.id === uid && p.state === "missed",
                    ) && (
                      <Badge variant="secondary" className="ml-2">
                        Missed
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="w-24">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Call ${call.title}`}
                        title="Call"
                        disabled={
                          !list.data?.configured ||
                          !!joining ||
                          (!!active && active.callId !== call.id)
                        }
                        onClick={() => callAgain(call)}
                      >
                        <Phone />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Message people in ${call.title}`}
                        title="Message"
                        disabled={direct.isPending}
                        onClick={() => message(call)}
                      >
                        <MessageSquare />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {!items.length && (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="py-10 text-center text-muted-foreground"
                  >
                    No calls here yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
      {direct.error && (
        <p role="alert" className="type-body text-destructive">
          {direct.error.message}
        </p>
      )}
      <Dialog
        open={!!messageCall}
        onOpenChange={(open) => {
          if (!open) setMessageCall(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Message a participant</DialogTitle>
            <DialogDescription>
              Choose who you want to message.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            {messageCall?.participants
              .filter((p) => p.id !== uid)
              .map((person) => (
                <Button
                  key={person.id}
                  variant="ghost"
                  className="w-full justify-start"
                  disabled={!person.email || direct.isPending}
                  onClick={() => direct.mutate(person.email!)}
                >
                  <ProfileAvatar name={person.name} image={person.image} />
                  {person.name}
                </Button>
              ))}
          </div>
        </DialogContent>
      </Dialog>
      <SidePanel
        id="call-details"
        title="Call details"
        width="28rem"
        open={!!selected}
        onOpenChange={(open) => {
          if (!open)
            void navigate({ to: "/calls", search: { view: search.view } });
        }}
      >
        {selected && (
          <div className="space-y-5 p-4">
            <div className="space-y-2">
              <h2 className="type-section-title break-words">
                {selected.title}
              </h2>
              <Badge variant="outline" className="capitalize">
                {selected.status}
              </Badge>
              <p className="type-body text-muted-foreground">
                {format(selected.startsAt ?? selected.createdAt)}
                {selected.startsAt
                  ? ` · ${selected.durationMinutes} minutes`
                  : ""}
              </p>
            </div>
            {joinable && (
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={
                    !!joining ||
                    (!!active && active.callId !== selected.id) ||
                    !list.data?.configured
                  }
                  onClick={() => void join(selected.id)}
                >
                  {joining === selected.id ? (
                    <OrbitalLoader className="size-4" />
                  ) : (
                    <Phone />
                  )}
                  {active?.callId === selected.id ? "In call" : "Join call"}
                </Button>
                {me?.state === "invited" && selected.createdBy !== uid && (
                  <Button
                    variant="outline"
                    onClick={() =>
                      void act(selected.id, "decline").catch(() => {})
                    }
                  >
                    Decline
                  </Button>
                )}
              </div>
            )}
            {selected.status === "scheduled" && !joinable && (
              <p className="type-caption text-muted-foreground">
                Join opens 10 minutes before the scheduled start. The call will
                appear in your upcoming meetings.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {!["ended", "cancelled"].includes(selected.status) && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openComposer({ inviteCall: selected })}
                >
                  <UserPlus />
                  Add people
                </Button>
              )}
              {selected.createdBy === uid &&
                !["ended", "cancelled"].includes(selected.status) && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setError("");
                      setEnding(selected.id);
                    }}
                  >
                    <PhoneOff />
                    {selected.status === "scheduled"
                      ? "Cancel call"
                      : "End for everyone"}
                  </Button>
                )}
            </div>
            <section className="space-y-3">
              <h3 className="type-label">People</h3>
              <ul className="space-y-3">
                {selected.participants.map((p) => (
                  <li key={p.id} className="flex min-w-0 items-center gap-3">
                    <ProfileAvatar name={p.name} image={p.image} />
                    <span className="type-body min-w-0 flex-1 truncate">
                      {p.name}
                      {p.id === uid ? " (you)" : ""}
                    </span>
                    <span className="type-caption capitalize text-muted-foreground">
                      {p.state === "connecting" ? "Connecting…" : p.state}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </SidePanel>
      <Dialog
        open={!!ending}
        onOpenChange={(open) => {
          if (!open && !busy) setEnding(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>End this call for everyone?</DialogTitle>
            <DialogDescription>
              Scheduled calls will be cancelled. Anyone connected will be
              disconnected.
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="type-body text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setEnding(null)}
            >
              Keep call
            </Button>
            <Button
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void act(ending!, "end")
                  .then(() => setEnding(null))
                  .catch((e) => setError(e.message))
                  .finally(() => setBusy(false));
              }}
            >
              End call
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
export function CallAgenda({ day }: { day: string }) {
  const { list } = useCalls();
  const navigate = useNavigate();
  const items =
    list.data?.items.filter(
      (c) =>
        c.startsAt &&
        !["ended", "cancelled"].includes(c.status) &&
        new Date(c.startsAt).toLocaleDateString("en-CA") === day,
    ) ?? [];
  if (!items.length) return null;
  return (
    <div className="space-y-2">
      <h4 className="type-label">Scheduled calls</h4>
      {items.map((c) => (
        <button
          key={c.id}
          className="flex w-full items-start gap-2 rounded-md border p-2 text-left hover:bg-accent"
          onClick={() =>
            void navigate({ to: "/calls", search: { call: c.id } })
          }
        >
          <Phone className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0">
            <span className="type-body block truncate">{c.title}</span>
            <span className="type-caption text-muted-foreground">
              {new Date(c.startsAt!).toLocaleTimeString(undefined, {
                hour: "numeric",
                minute: "2-digit",
              })}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}
