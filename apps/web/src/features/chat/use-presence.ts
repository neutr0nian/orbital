import { useEffect } from "react";
export function usePresence() {
  useEffect(() => {
    let connectionId = crypto.randomUUID(),
      stopped = false,
      lastActive = Date.now(),
      lastState = "";
    let pending = Promise.resolve();
    function send(force = false) {
      if (stopped) return;
      const state =
        document.visibilityState === "visible" &&
        document.hasFocus() &&
        Date.now() - lastActive < 5 * 60_000
          ? "online"
          : "away";
      if (!force && state === lastState) return;
      lastState = state;
      const id = connectionId;
      pending = pending
        .then(async () => {
          if (stopped) return;
          await fetch("/api/chat/presence", {
            method: "POST",
            credentials: "same-origin",
            keepalive: true,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ connectionId: id, state }),
          });
        })
        .catch(() => {
          lastState = "";
        });
    }
    function activity() {
      lastActive = Date.now();
      send();
    }
    function offline() {
      const id = connectionId;
      void pending
        .finally(() =>
          fetch(`/api/chat/presence/${id}`, {
            method: "DELETE",
            credentials: "same-origin",
            keepalive: true,
          }),
        )
        .catch(() => {});
    }
    function resume() {
      offline();
      connectionId = crypto.randomUUID();
      lastState = "";
      activity();
    }
    const timer = setInterval(() => send(true), 30_000);
    for (const event of ["pointerdown", "keydown", "mousemove", "focus"])
      window.addEventListener(event, activity);
    window.addEventListener("blur", sendOnVisibility);
    document.addEventListener("visibilitychange", sendOnVisibility);
    window.addEventListener("pagehide", offline);
    window.addEventListener("pageshow", resume);
    function sendOnVisibility() {
      send(true);
    }
    send(true);
    return () => {
      stopped = true;
      clearInterval(timer);
      offline();
      for (const event of ["pointerdown", "keydown", "mousemove", "focus"])
        window.removeEventListener(event, activity);
      window.removeEventListener("blur", sendOnVisibility);
      document.removeEventListener("visibilitychange", sendOnVisibility);
      window.removeEventListener("pagehide", offline);
      window.removeEventListener("pageshow", resume);
    };
  }, []);
}
