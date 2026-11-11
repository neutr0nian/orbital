import { useNotifications } from "@/features/notifications/notifications-provider";
import { useEffect, useRef, type RefObject } from "react";

/** Acknowledge only displayed messages, after a short dwell in the active document. */
export function useReadVisibleMessages(
  root: RefObject<HTMLDivElement | null>,
  messageKey: string,
) {
  const acknowledged = useRef(new Set<string>());
  const {
    readMessages: { mutateAsync },
  } = useNotifications();
  useEffect(() => {
    const container = root.current;
    if (!container) return;
    let stopped = false;
    let sending = false;
    let flushTimer: ReturnType<typeof setTimeout> | undefined;
    const visible = new Set<string>();
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const ready = new Set<string>();
    const active = () =>
      document.visibilityState === "visible" && document.hasFocus();
    async function flush() {
      if (stopped || sending || !active()) return;
      const batch = [...ready]
        .filter((id) => visible.has(id) && !acknowledged.current.has(id))
        .slice(0, 100);
      if (!batch.length) return;
      sending = true;
      try {
        await mutateAsync(batch);
        for (const id of batch) {
          acknowledged.current.add(id);
          ready.delete(id);
        }
      } catch {
        /* Retry while the same messages remain visible; never clear locally on failure. */
      } finally {
        sending = false;
      }
    }
    function schedule(id: string) {
      if (!active() || timers.has(id) || acknowledged.current.has(id)) return;
      timers.set(
        id,
        setTimeout(() => {
          timers.delete(id);
          if (!stopped && active() && visible.has(id)) {
            ready.add(id);
            if (!flushTimer)
              flushTimer = setTimeout(() => {
                flushTimer = undefined;
                void flush();
              }, 25);
          }
        }, 500),
      );
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.messageId;
          if (!id) continue;
          // For very tall messages, 48px in view is sufficient; full short messages must be visible.
          const seen =
            entry.isIntersecting &&
            entry.intersectionRect.height >=
              Math.min(entry.boundingClientRect.height, 48);
          if (seen) {
            visible.add(id);
            schedule(id);
          } else {
            visible.delete(id);
            ready.delete(id);
            clearTimeout(timers.get(id));
            timers.delete(id);
          }
        }
      },
      { root: container, threshold: [0, 0.01, 0.25, 0.5, 0.75, 1] },
    );
    container
      .querySelectorAll<HTMLElement>("[data-message-id]")
      .forEach((element) => observer.observe(element));
    function activity() {
      if (active()) {
        visible.forEach(schedule);
        void flush();
      } else {
        timers.forEach(clearTimeout);
        timers.clear();
        ready.clear();
      }
    }
    window.addEventListener("focus", activity);
    window.addEventListener("blur", activity);
    document.addEventListener("visibilitychange", activity);
    const retry = setInterval(() => {
      visible.forEach(schedule);
      void flush();
    }, 5000);
    return () => {
      stopped = true;
      observer.disconnect();
      timers.forEach(clearTimeout);
      clearInterval(retry);
      clearTimeout(flushTimer);
      window.removeEventListener("focus", activity);
      window.removeEventListener("blur", activity);
      document.removeEventListener("visibilitychange", activity);
    };
  }, [root, messageKey, mutateAsync]);
}
