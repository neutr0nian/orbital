import { ProfileAvatar } from "@/components/profile-avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  RoomAudioRenderer,
  RoomContext,
  useAudioPlayback,
  useConnectionState,
  useLocalParticipant,
  useMediaDevices,
  useParticipants,
  useTracks,
  VideoTrack,
} from "@livekit/components-react";
import { useNavigate } from "@tanstack/react-router";
import type { VoiceCall } from "@teamspace/shared";
import { ConnectionState, Track } from "livekit-client";
import {
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  MonitorUp,
  Phone,
  PhoneOff,
  UserPlus,
} from "lucide-react";
import { useContext, useEffect, useState } from "react";
import type { Active } from "./calls-provider";
export default function CallMedia({
  active,
  ...props
}: Parameters<typeof ActiveCallBar>[0] & { active: Active }) {
  return (
    <RoomContext.Provider value={active.room}>
      <RoomAudioRenderer />
      <ActiveCallBar {...props} />
    </RoomContext.Provider>
  );
}
function ActiveCallBar({
  call,
  leave,
  invite,
}: {
  call?: VoiceCall;
  leave: () => Promise<void>;
  invite: () => void;
}) {
  const navigate = useNavigate();
  const participants = useParticipants();
  const { localParticipant, isMicrophoneEnabled, isScreenShareEnabled } =
    useLocalParticipant();
  const connection = useConnectionState();
  const devices = useMediaDevices({ kind: "audioinput" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [device, setDevice] = useState("default");
  const [sharingBusy, setSharingBusy] = useState(false);
  const [screenOpen, setScreenOpen] = useState(false);
  const screenTracks = useTracks([Track.Source.ScreenShare]);
  const screenIds = screenTracks.map((t) => t.publication.trackSid).join(",");
  const canShare =
    typeof navigator.mediaDevices?.getDisplayMedia === "function";
  useEffect(() => {
    setScreenOpen(!!screenIds);
  }, [screenIds]);
  async function toggleScreen() {
    setSharingBusy(true);
    setError("");
    try {
      await localParticipant.setScreenShareEnabled(!isScreenShareEnabled, {
        audio: true,
      });
    } catch (reason) {
      setError(
        reason instanceof DOMException &&
          ["NotAllowedError", "AbortError"].includes(reason.name)
          ? "Screen sharing wasn’t started. Choose a screen, window, or tab to share."
          : "Unable to share your screen. Check your browser’s screen-recording permissions and try again.",
      );
    } finally {
      setSharingBusy(false);
    }
  }
  const room = useContext(RoomContext)!;
  const { canPlayAudio, startAudio } = useAudioPlayback(room);
  async function toggle() {
    setBusy(true);
    setError("");
    try {
      await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Microphone unavailable.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div
        className="fixed right-4 bottom-4 left-18 z-40 mx-auto flex max-w-2xl flex-wrap items-center gap-3 rounded-lg border bg-background p-3 shadow-sm"
        role="region"
        aria-label="Active voice call"
      >
        <Phone className="size-4" />
        <button
          className="min-w-0 flex-1 text-left"
          onClick={() =>
            void navigate({ to: "/calls", search: { call: call?.id } })
          }
        >
          <span className="type-label block truncate">
            {call?.title ?? "Voice call"}
          </span>
          <span className="type-caption text-muted-foreground">
            {connection === ConnectionState.Connected
              ? `${participants.length} connected`
              : connection === ConnectionState.Reconnecting
                ? "Reconnecting…"
                : "Connecting…"}
          </span>
        </button>
        <div className="flex -space-x-1">
          {participants.slice(0, 4).map((p) => (
            <span
              key={p.identity}
              title={`${p.name}${p.isSpeaking ? " · Speaking" : ""}`}
              className={p.isSpeaking ? "rounded-full ring-2 ring-ring" : ""}
            >
              <ProfileAvatar
                name={p.name ?? "Participant"}
                image={
                  call?.participants.find((u) =>
                    p.identity.startsWith(`${u.id}:`),
                  )?.image
                }
                size="sm"
              />
            </span>
          ))}
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={
            isMicrophoneEnabled ? "Mute microphone" : "Unmute microphone"
          }
          aria-pressed={!isMicrophoneEnabled}
          disabled={busy}
          onClick={() => void toggle()}
        >
          {isMicrophoneEnabled ? <Mic /> : <MicOff />}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Choose microphone"
              />
            }
          >
            <span className="type-caption">▾</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top">
            <DropdownMenuRadioGroup
              value={device}
              onValueChange={(v) => {
                setError("");
                void room
                  .switchActiveDevice("audioinput", v)
                  .then(() => setDevice(v))
                  .catch((e) => setError(e.message));
              }}
            >
              {devices.map((d) => (
                <DropdownMenuRadioItem key={d.deviceId} value={d.deviceId}>
                  {d.label || "Microphone"}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          variant={isScreenShareEnabled ? "secondary" : "ghost"}
          size="icon-sm"
          aria-label={
            isScreenShareEnabled ? "Stop sharing screen" : "Share screen"
          }
          title={
            canShare
              ? isScreenShareEnabled
                ? "Stop sharing screen"
                : "Share screen"
              : "Screen sharing is unavailable in this browser"
          }
          aria-pressed={isScreenShareEnabled}
          disabled={
            sharingBusy ||
            (!isScreenShareEnabled &&
              (!canShare || connection !== ConnectionState.Connected))
          }
          onClick={() => void toggleScreen()}
        >
          {isScreenShareEnabled ? <MonitorOff /> : <MonitorUp />}
        </Button>
        {screenTracks.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setScreenOpen(true)}
          >
            <Monitor />
            View screen{screenTracks.length > 1 ? "s" : ""}
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Add people to call"
          onClick={invite}
        >
          <UserPlus />
        </Button>
        <Button variant="outline" size="sm" onClick={() => void leave()}>
          <PhoneOff />
          Leave
        </Button>
        {!canPlayAudio && (
          <Button variant="outline" size="sm" onClick={() => void startAudio()}>
            Enable audio
          </Button>
        )}
        {error && (
          <p role="alert" className="type-caption w-full text-destructive">
            {error}
          </p>
        )}
      </div>
      <Dialog
        open={screenOpen && screenTracks.length > 0}
        onOpenChange={setScreenOpen}
      >
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-5xl max-h-[calc(100svh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Shared screen{screenTracks.length > 1 ? "s" : ""}
            </DialogTitle>
            <DialogDescription>
              {isScreenShareEnabled
                ? "You’re sharing your screen with this call."
                : "Live from your call."}
            </DialogDescription>
          </DialogHeader>
          <div
            className={`grid gap-4 ${screenTracks.length > 1 ? "md:grid-cols-2" : ""}`}
          >
            {screenTracks.map((track) => (
              <figure
                key={track.publication.trackSid}
                className="min-w-0 space-y-2"
              >
                <VideoTrack
                  trackRef={track}
                  className="aspect-video w-full max-h-[65svh] rounded-lg bg-black object-contain"
                  muted={track.participant.isLocal}
                />
                <figcaption className="type-caption text-muted-foreground">
                  {track.participant.isLocal
                    ? "Your screen"
                    : `${track.participant.name || "Participant"}’s screen`}
                </figcaption>
              </figure>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isScreenShareEnabled && (
              <Button
                variant="outline"
                disabled={sharingBusy}
                onClick={() => void toggleScreen()}
              >
                <MonitorOff />
                Stop sharing
              </Button>
            )}
            <Button variant="ghost" onClick={() => setScreenOpen(false)}>
              Minimize
            </Button>
          </div>
          {error && (
            <p role="alert" className="type-caption text-destructive">
              {error}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
