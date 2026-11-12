import { useEffect, useRef, useState } from "react";
import { id } from "../model";
import { useDemo } from "../store";
import { scenarioFor } from "./orb-scenarios";
export function useOrbRun(sessionId: string, repositoryId?: string) {
  const { setData } = useDemo();
  const [running, setRunning] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const active = useRef<string | null>(null);
  const stop = () => {
    clearInterval(timer.current);
    const messageId = active.current;
    active.current = null;
    setRunning(false);
    if (messageId)
      setData((current) => ({
        ...current,
        sessions: current.sessions.map((session) =>
          session.id === sessionId
            ? {
                ...session,
                messages: session.messages.map((message) =>
                  message.id === messageId
                    ? {
                        ...message,
                        phase: "stopped",
                        text: "Stopped. No changes were applied. You can send another request when you’re ready.",
                      }
                    : message,
                ),
              }
            : session,
        ),
      }));
  };
  useEffect(
    () => () => {
      clearInterval(timer.current);
      const messageId = active.current;
      if (messageId)
        setData((current) => ({
          ...current,
          sessions: current.sessions.map((session) => ({
            ...session,
            messages: session.messages.map((message) =>
              message.id === messageId && message.phase === "running"
                ? {
                    ...message,
                    phase: "stopped",
                    text: "This demo run was interrupted. Send the request again to continue.",
                  }
                : message,
            ),
          })),
        }));
    },
    [setData],
  );
  const send = (text: string, parent?: string) => {
    if (active.current || !text.trim()) return;
    const scenario = scenarioFor(text),
      messageId = id();
    active.current = messageId;
    setRunning(true);
    setData((current) => ({
      ...current,
      sessions: current.sessions.map((session) =>
        session.id === sessionId
          ? {
              ...session,
              name:
                session.name === "New conversation"
                  ? text.slice(0, 44)
                  : session.name,
              messages: [
                ...session.messages,
                { id: id(), author: "you", text, parent },
                {
                  id: messageId,
                  author: "orb",
                  parent,
                  text: "",
                  phase: "running",
                  activity: scenario.steps,
                  completedSteps: 0,
                  repositoryId,
                },
              ],
            }
          : session,
      ),
    }));
    let completed = 0;
    timer.current = setInterval(() => {
      completed++;
      const finished = completed >= scenario.steps.length;
      setData((current) => ({
        ...current,
        sessions: current.sessions.map((session) =>
          session.id === sessionId
            ? {
                ...session,
                messages: session.messages.map((message) =>
                  message.id === messageId
                    ? {
                        ...message,
                        completedSteps: completed,
                        phase: finished ? "complete" : "running",
                        text: finished ? scenario.text : "",
                        proposal: finished ? scenario.proposal : undefined,
                      }
                    : message,
                ),
              }
            : session,
        ),
      }));
      if (finished) {
        clearInterval(timer.current);
        active.current = null;
        setRunning(false);
      }
    }, 1150);
  };
  return { send, stop, running };
}
