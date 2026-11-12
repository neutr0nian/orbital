import { openPullRequest } from "./engineering/actions";
import { id, today, type DemoState } from "./model";

/** One local transaction per reviewed proposal. Double clicks cannot duplicate work. */
export function approveProposal(
  current: DemoState,
  sessionId: string,
  messageId: string,
): DemoState {
  const message = current.sessions
    .find((session) => session.id === sessionId)
    ?.messages.find((item) => item.id === messageId);
  if (!message?.proposal || message.approved) return current;
  const next = { ...current };
  if (message.proposal === "ticket") {
    const nextKey =
      Math.max(
        0,
        ...current.tickets.map(
          (ticket) => Number(ticket.key.replace("ORB-", "")) || 0,
        ),
      ) + 1;
    next.tickets = [
      ...current.tickets,
      {
        id: id(),
        key: `ORB-${nextKey}`,
        title: "Keep skipped tasks available on Home",
        description:
          "<p>From the onboarding brief: save progress and let teammates resume their checklist.</p>",
        status: "Planned",
        priority: "Medium",
        assignee: "alex",
        sprint: current.sprints[0]?.id ?? "",
        version: current.versions[0]?.id ?? "",
        comments: [],
      },
    ];
  } else if (message.proposal === "event") {
    next.events = [
      ...current.events,
      {
        id: id(),
        title: "Onboarding review with Launch crew",
        date: today(),
        time: "14:00",
      },
    ];
  } else if (message.proposal === "pr") {
    const task = current.engineeringTasks[0];
    if (!task) return current;
    const result = openPullRequest(current, task);
    if (result === current) return current;
    next.pullRequests = result.pullRequests;
  } else return current;
  next.sessions = current.sessions.map((session) =>
    session.id === sessionId
      ? {
          ...session,
          messages: session.messages.map((item) =>
            item.id === messageId ? { ...item, approved: true } : item,
          ),
        }
      : session,
  );
  return next;
}
