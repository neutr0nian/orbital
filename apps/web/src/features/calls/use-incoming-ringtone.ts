import { useCallback, useEffect, useRef, useState } from "react";
/** A local, looping double ring. Browser policy may require a user gesture. */
export function useIncomingRingtone(callId: string | null) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const current = useRef(callId);
  current.current = callId;
  const generation = useRef(0);
  const silenced = useRef<string | null>(null);
  const [blocked, setBlocked] = useState(false),
    [muted, setMuted] = useState(false);
  const stop = useCallback(() => {
    generation.current++;
    const a = audio.current;
    if (a) {
      a.pause();
      a.currentTime = 0;
    }
    setBlocked(false);
  }, []);
  const play = useCallback(async () => {
    if (!current.current || silenced.current === current.current) return;
    const a = audio.current ?? new Audio("/sounds/incoming-call.wav");
    audio.current = a;
    a.loop = true;
    a.volume = 0.65;
    if (!a.paused && !a.ended) {
      setBlocked(false);
      return;
    }
    const version = ++generation.current;
    try {
      await a.play();
      if (!current.current || silenced.current === current.current) {
        a.pause();
        a.currentTime = 0;
        return;
      }
      if (version === generation.current) setBlocked(false);
    } catch (error) {
      if (
        version === generation.current &&
        current.current &&
        silenced.current !== current.current
      )
        setBlocked(true);
    }
  }, []);
  useEffect(() => {
    stop();
    silenced.current = null;
    setMuted(false);
    if (callId) void play();
    return stop;
  }, [callId, play, stop]);
  // Unlock this same media element from a genuine interaction, without playing a ring.
  useEffect(() => {
    const unlock = () => {
      if (current.current) {
        if (silenced.current !== current.current) void play();
        return;
      }
      if (audio.current) return;
      const a = new Audio("/sounds/incoming-call.wav");
      audio.current = a;
      a.preload = "auto";
      a.volume = 0;
      const version = ++generation.current;
      void a
        .play()
        .then(() => {
          if (version === generation.current && !current.current) {
            a.pause();
            a.currentTime = 0;
          }
          a.volume = 0.65;
        })
        .catch(() => {
          if (audio.current === a && !current.current) audio.current = null;
        });
    };
    document.addEventListener("pointerdown", unlock, { capture: true });
    document.addEventListener("keydown", unlock, { capture: true });
    return () => {
      document.removeEventListener("pointerdown", unlock, { capture: true });
      document.removeEventListener("keydown", unlock, { capture: true });
    };
  }, [play]);
  useEffect(
    () => () => {
      generation.current++;
      const a = audio.current;
      if (a) {
        a.pause();
        a.removeAttribute("src");
        a.load();
      }
      audio.current = null;
    },
    [],
  );
  const silence = () => {
    silenced.current = current.current;
    setMuted(true);
    stop();
  };
  return { blocked, muted, enable: play, silence, stop };
}
