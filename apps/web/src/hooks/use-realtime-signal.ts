import { useEffect, useRef, useState } from "react";

type SignalCallbacks = {
  onSignal: (type: string) => void;
  onConnected?: () => void;
};
/** Signals invalidate feature-owned queries. They never become authoritative application data. */
export function useRealtimeSignal(
  path: string,
  callbacks: SignalCallbacks,
  maxRetryMs = 15_000,
) {
  const [connected, setConnected] = useState(false);
  const latest = useRef(callbacks);
  latest.current = callbacks;
  useEffect(() => {
    let stopped = false;
    let socket: WebSocket | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    function connect() {
      const protocol = location.protocol === "https:" ? "wss:" : "ws:";
      socket = new WebSocket(`${protocol}//${location.host}/api${path}`);
      socket.onopen = () => {
        if (stopped) return;
        attempt = 0;
        setConnected(true);
        latest.current.onConnected?.();
      };
      socket.onmessage = (event) => {
        if (stopped) return;
        let signal: unknown;
        try {
          signal = JSON.parse(event.data);
        } catch {
          return;
        }
        if (
          signal &&
          typeof signal === "object" &&
          "type" in signal &&
          typeof signal.type === "string"
        )
          latest.current.onSignal(signal.type);
      };
      socket.onerror = () => socket?.close();
      socket.onclose = () => {
        if (stopped) return;
        setConnected(false);
        timer = setTimeout(
          connect,
          Math.min(1000 * 2 ** Math.min(attempt++, 8), maxRetryMs),
        );
      };
    }
    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      socket?.close();
    };
  }, [path, maxRetryMs]);
  return connected;
}
