import { OrbitalLoader } from "@/components/loading";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { UserSearch, type SearchPerson } from "@/features/chat/user-search";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { CallsList, VoiceCall } from "@teamspace/shared";
import type { LocalAudioTrack, Room } from "livekit-client";
import { CalendarClock, Phone, UserPlus, X } from "lucide-react";
import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { callApi } from "./api";
import { useIncomingRingtone } from "./use-incoming-ringtone";

const CallMedia = lazy(() => import("./call-media"));
type Composer = {
  conversationId?: string;
  title?: string;
  schedule?: boolean;
  inviteCall?: VoiceCall;
  people?: SearchPerson[];
};
export type Active = { callId: string; connectionId: string; room: Room };
type CallsContext = {
  list: ReturnType<typeof useQuery<CallsList>>;
  openComposer: (value?: Composer) => void;
  join: (id: string) => Promise<void>;
  leave: () => Promise<void>;
  active: Active | null;
  joining: string | null;
  error: string;
  act: (id: string, operation: "end" | "decline") => Promise<void>;
};
const Context = createContext<CallsContext | null>(null);
export function useCalls() {
  const c = useContext(Context);
  if (!c) throw Error("CallsProvider required");
  return c;
}
export function CallsProvider({ children }: { children: ReactNode }) {
  const cache = useQueryClient();
  const navigate = useNavigate();
  const list = useQuery({
    queryKey: ["calls"],
    queryFn: () => callApi<CallsList>(),
    refetchInterval: 5000,
    retry: 1,
  });
  const [composer, setComposer] = useState<Composer | null>(null),
    [active, setActive] = useState<Active | null>(null),
    [joining, setJoining] = useState<string | null>(null),
    [error, setError] = useState("");
  const live = useRef<Active | null>(null);
  const joiningRef = useRef(false);
  const mounted = useRef(true);
  const refresh = async () => {
    await Promise.all([
      cache.invalidateQueries({ queryKey: ["calls"] }),
      cache.invalidateQueries({ queryKey: ["notifications"] }),
    ]);
  };
  async function leave() {
    const current = live.current;
    if (!current) return;
    live.current = null;
    setActive(null);
    await current.room.disconnect();
    try {
      await callApi(`/${current.callId}/leave`, "POST", {
        connectionId: current.connectionId,
      });
      await refresh();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to update call history.",
      );
    }
  }
  async function join(id: string) {
    if (joiningRef.current) return;
    if (live.current) {
      if (live.current.callId === id) {
        void navigate({ to: "/calls", search: { call: id } });
        return;
      }
      setError("Leave your current call before joining another.");
      return;
    }
    joiningRef.current = true;
    setJoining(id);
    setError("");
    const connectionId = crypto.randomUUID();
    let room: Room | null = null;
    let reserved = false;
    let pendingTrack: LocalAudioTrack | null = null;
    try {
      const { Room, RoomEvent, createLocalAudioTrack } =
        await import("livekit-client");
      // Microphone permission is requested only from an explicit Start/Join/Accept action.
      room = new Room({
        adaptiveStream: true,
        dynacast: true,
        audioCaptureDefaults: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      const microphone = await createLocalAudioTrack({
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      });
      pendingTrack = microphone;
      const token = await callApi<{ token: string; url: string }>(
        `/${id}/join`,
        "POST",
        { connectionId },
      );
      reserved = true;
      if (!mounted.current) throw Error("Call cancelled.");
      await room.connect(token.url, token.token);
      if (!mounted.current) throw Error("Call cancelled.");
      await room.localParticipant.publishTrack(pendingTrack!);
      pendingTrack = null;
      const current = { callId: id, connectionId, room };
      live.current = current;
      if (mounted.current) setActive(current);
      room.on(RoomEvent.Disconnected, () => {
        if (live.current?.connectionId !== connectionId) return;
        live.current = null;
        if (mounted.current) {
          setActive(null);
          setError("Call disconnected. You can rejoin from Calls.");
        }
        void callApi(`/${id}/leave`, "POST", { connectionId })
          .then(refresh)
          .catch(() => {});
      });
      await refresh();
    } catch (e) {
      pendingTrack?.stop();
      await room?.disconnect();
      if (reserved)
        await callApi(`/${id}/leave`, "POST", { connectionId }).catch(() => {});
      setError(
        e instanceof Error
          ? e.message
          : "Unable to join call. Check microphone access and try again.",
      );
    } finally {
      joiningRef.current = false;
      if (mounted.current) setJoining(null);
    }
  }
  async function act(id: string, operation: "end" | "decline") {
    setError("");
    try {
      await callApi(`/${id}/${operation}`, "POST", {});
      if (operation === "end" && live.current?.callId === id) await leave();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update call.");
      throw e;
    }
  }
  useEffect(() => {
    mounted.current = true;
    const unload = () => {
      const c = live.current;
      if (c)
        void fetch(`/api/calls/${c.callId}/leave`, {
          method: "POST",
          credentials: "same-origin",
          keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ connectionId: c.connectionId }),
        });
    };
    window.addEventListener("pagehide", unload);
    return () => {
      mounted.current = false;
      window.removeEventListener("pagehide", unload);
      const c = live.current;
      live.current = null;
      if (c) {
        void c.room.disconnect();
        void callApi(`/${c.callId}/leave`, "POST", {
          connectionId: c.connectionId,
        }).catch(() => {});
      }
    };
  }, []);
  useEffect(() => {
    if (!active) return;
    const call = list.data?.items.find((c) => c.id === active.callId);
    if (call && ["ended", "cancelled"].includes(call.status)) void leave();
  }, [list.data, active?.callId]);
  const incoming = list.data?.items.find(
    (c) =>
      !c.startsAt &&
      ["ringing", "active"].includes(c.status) &&
      c.createdBy !== list.data.userId &&
      c.participants.some(
        (p) => p.id === list.data!.userId && p.state === "invited",
      ),
  );
  const ringtone = useIncomingRingtone(
    incoming && !active && !joining ? incoming.id : null,
  );
  return (
    <Context.Provider
      value={{
        list,
        openComposer: (value = {}) => setComposer(value),
        join,
        leave,
        active,
        joining,
        error,
        act,
      }}
    >
      {children}
      {error && (
        <div
          role="alert"
          className="fixed right-4 bottom-24 z-40 flex max-w-sm items-start gap-2 rounded-lg border bg-background p-3 shadow-sm"
        >
          <p className="type-body">{error}</p>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Dismiss call error"
            onClick={() => setError("")}
          >
            <X />
          </Button>
        </div>
      )}
      {incoming && !active && (
        <div
          role="status"
          aria-label="Incoming voice call"
          className="fixed top-16 right-4 z-40 w-80 space-y-3 rounded-lg border bg-background p-4 shadow-sm"
        >
          <div className="flex items-center gap-3">
            <Phone className="size-5" />
            <div>
              <p className="type-label">{incoming.title}</p>
              <p className="type-caption text-muted-foreground">
                Hosted by{" "}
                {
                  incoming.participants.find((p) => p.id === incoming.createdBy)
                    ?.name
                }
              </p>
            </div>
          </div>
          {ringtone.blocked && (
            <div className="space-y-2">
              <p className="type-caption text-muted-foreground">
                Your browser blocked the ringtone.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void ringtone.enable()}
              >
                Enable call sounds
              </Button>
            </div>
          )}
          {!ringtone.muted && (
            <Button variant="ghost" size="sm" onClick={ringtone.silence}>
              Silence ringtone
            </Button>
          )}
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={!!joining}
              onClick={() => {
                ringtone.stop();
                void join(incoming.id);
              }}
            >
              {joining === incoming.id ? (
                <OrbitalLoader className="size-4" />
              ) : (
                <Phone />
              )}
              Accept
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!!joining}
              onClick={() => {
                ringtone.silence();
                void act(incoming.id, "decline").catch(() => {});
              }}
            >
              Decline
            </Button>
          </div>
        </div>
      )}
      {active && (
        <Suspense
          fallback={
            <div
              role="status"
              className="fixed right-4 bottom-4 z-40 rounded-lg border bg-background p-3 type-body"
            >
              Connecting audio controls…
            </div>
          }
        >
          <CallMedia
            active={active}
            call={list.data?.items.find((c) => c.id === active.callId)}
            leave={leave}
            invite={() =>
              setComposer({
                inviteCall: list.data?.items.find(
                  (c) => c.id === active.callId,
                ),
              })
            }
          />
        </Suspense>
      )}
      {composer && (
        <CallComposer
          value={composer}
          close={() => setComposer(null)}
          onCreated={async (id, scheduled) => {
            setComposer(null);
            await refresh();
            void navigate({ to: "/calls", search: { call: id } });
            if (!scheduled) await join(id);
          }}
        />
      )}
    </Context.Provider>
  );
}
export function CallComposer({
  value,
  close,
  onCreated,
}: {
  value: Composer;
  close: () => void;
  onCreated: (id: string, scheduled: boolean) => Promise<void>;
}) {
  const [selected, setSelected] = useState<SearchPerson[]>(value.people ?? []),
    [schedule, setSchedule] = useState(!!value.schedule),
    [clientId] = useState(() => crypto.randomUUID());
  const [title, setTitle] = useState(value.title ?? "Voice call");
  const [duration, setDuration] = useState("30");
  const mutation = useMutation({
    mutationFn: (start: string | null) =>
      value.inviteCall
        ? callApi(`/${value.inviteCall.id}/invite`, "POST", {
            userIds: selected.map((p) => p.id),
          })
        : callApi<{ id: string }>("", "POST", {
            clientId,
            title,
            conversationId: value.conversationId ?? null,
            userIds: selected.map((p) => p.id),
            startsAt: schedule ? new Date(start!).toISOString() : null,
            durationMinutes: Number(duration),
          }),
    onSuccess: async (data) => {
      if (value.inviteCall) {
        close();
        return;
      }
      await onCreated((data as { id: string }).id, schedule);
    },
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) close();
      }}
    >
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {value.inviteCall
              ? "Add people"
              : schedule
                ? "Schedule a call"
                : "Start a call"}
          </DialogTitle>
          <DialogDescription>
            {value.inviteCall
              ? "People invited to this call do not gain access to its conversation."
              : value.conversationId
                ? "Conversation members will be invited. You can invite additional people."
                : "Invite people from Orbital to a voice call."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate(
              new FormData(e.currentTarget).get("startsAt") as string | null,
            );
          }}
        >
          {!value.inviteCall && (
            <>
              <label className="type-label block space-y-1">
                Title
                <Input
                  required
                  maxLength={200}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="schedule-call"
                  type="checkbox"
                  checked={schedule}
                  onChange={(e) => setSchedule(e.target.checked)}
                />
                <label htmlFor="schedule-call" className="type-body">
                  Schedule for later
                </label>
              </div>
              {schedule && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="type-label space-y-1">
                    Start time
                    <Input type="datetime-local" required name="startsAt" />
                    <span className="type-caption text-muted-foreground">
                      {Intl.DateTimeFormat().resolvedOptions().timeZone}
                    </span>
                  </label>
                  <label className="type-label space-y-1">
                    Duration (minutes)
                    <Input
                      type="number"
                      min={5}
                      max={240}
                      required
                      value={duration}
                      onChange={(e) => setDuration(e.target.value)}
                    />
                  </label>
                  <p className="type-caption text-muted-foreground sm:col-span-2">
                    In-app reminder 10 minutes before. Joining is available 10
                    minutes before the start.
                  </p>
                </div>
              )}
            </>
          )}
          <div className="space-y-2">
            <label htmlFor="call-people" className="type-label">
              {value.conversationId ? "Additional people" : "People"}
            </label>
            <UserSearch
              key={selected.map((p) => p.id).join("|")}
              id="call-people"
              required={false}
              exclude={[
                ...selected.map((p) => p.id),
                ...(value.inviteCall?.participants.map((p) => p.id) ?? []),
              ]}
              onSelect={(person) => {
                if (!selected.some((p) => p.id === person.id))
                  setSelected([...selected, person]);
              }}
            />
            <div className="space-y-2">
              {selected.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center gap-2 rounded-md border p-2"
                >
                  <ProfileAvatar name={p.name} image={p.image} size="sm" />
                  <span className="type-body min-w-0 flex-1 truncate">
                    {p.name}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Remove ${p.name}`}
                    onClick={() =>
                      setSelected(selected.filter((v) => v.id !== p.id))
                    }
                  >
                    <X />
                  </Button>
                </div>
              ))}
            </div>
          </div>
          {mutation.error && (
            <p role="alert" className="type-body text-destructive">
              {mutation.error.message}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={mutation.isPending}
              onClick={close}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                mutation.isPending ||
                (!value.conversationId && !selected.length)
              }
            >
              {mutation.isPending ? (
                <OrbitalLoader className="size-4" />
              ) : value.inviteCall ? (
                <UserPlus />
              ) : schedule ? (
                <CalendarClock />
              ) : (
                <Phone />
              )}
              {value.inviteCall
                ? "Invite"
                : schedule
                  ? "Schedule"
                  : "Start call"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
