import { seedEngineeringTasks } from "./engineering/fixtures";
import type {
  EngineeringTask,
  DemoPullRequest,
  RunStep,
} from "./engineering/types";
export type Person = { id: string; name: string; email: string; image: string };
export type Message = {
  id: string;
  author: string;
  html: string;
  time: string;
  parent?: string;
  starred?: boolean;
};
export type Conversation = {
  id: string;
  name: string;
  team: boolean;
  favorite: boolean;
  members: string[];
  messages: Message[];
  unread: number;
};
export const statuses = [
  "Backlog",
  "Planned",
  "In progress",
  "Review",
  "Done",
] as const;
export type Status = (typeof statuses)[number];
export type Ticket = {
  id: string;
  key: string;
  title: string;
  description: string;
  status: Status;
  priority: string;
  assignee: string;
  sprint: string;
  version: string;
  comments: Message[];
};
export type Page = {
  favorite?: boolean;
  id: string;
  title: string;
  html: string;
  shared: string[];
};
export type Milestone = {
  id: string;
  name: string;
  start: string;
  end: string;
};
export type Event = {
  id: string;
  title: string;
  date: string;
  time: string;
  favorite?: boolean;
};
export type Repository = {
  id: string;
  name: string;
  branch: string;
  team: string;
  provider?: "github" | "gitlab";
  scope?: "read" | "propose";
  context?: string[];
};
export type AgentMessage = {
  starred?: boolean;
  id: string;
  author: "you" | "orb";
  text: string;
  proposal?: string;
  approved?: boolean;
  activity?: RunStep[];
  repositoryId?: string;
  phase?: "running" | "complete" | "stopped";
  completedSteps?: number;
  parent?: string;
};
export type AgentSession = {
  taskId?: string;
  members?: string[];
  id: string;
  name: string;
  messages: AgentMessage[];
};
export type DemoState = {
  people: Person[];
  conversations: Conversation[];
  pages: Page[];
  tickets: Ticket[];
  sprints: Milestone[];
  versions: Milestone[];
  events: Event[];
  repositories: Repository[];
  sessions: AgentSession[];
  pullRequests: DemoPullRequest[];
  engineeringTasks: EngineeringTask[];
  feedback: string[];
};
export const storageKey = "orbital-design-prototype-v1";
export const id = () => crypto.randomUUID();
export const today = () => new Date().toLocaleDateString("en-CA");
export function seedDemo(): DemoState {
  const people = [
    {
      id: "maya",
      name: "Maya Chen",
      email: "maya@example.test",
      image: "/avatars/rocket.svg",
    },
    {
      id: "alex",
      name: "Alex Morgan",
      email: "alex@example.test",
      image: "/avatars/planet.svg",
    },
    {
      id: "sam",
      name: "Sam Patel",
      email: "sam@example.test",
      image: "/avatars/comet.svg",
    },
  ];
  const message = (author: string, html: string): Message => ({
    id: id(),
    author,
    html,
    time: new Date().toISOString(),
  });
  const first = message(
    "alex",
    "<p>The onboarding brief is ready. Can we review the first-project checklist together?</p>",
  );
  return {
    people,
    conversations: [
      {
        id: "launch",
        name: "Launch crew",
        team: true,
        favorite: true,
        members: ["maya", "alex", "sam"],
        unread: 2,
        messages: [
          first,
          {
            ...message(
              "sam",
              "<p>Let’s keep skipped tasks visible on Home. I’ll cover the QA checks.</p>",
            ),
            parent: first.id,
          },
          message(
            "maya",
            "<p>Agreed. @Orb can help turn the discussion into tickets.</p>",
          ),
        ],
      },
      {
        id: "alex",
        name: "Alex Morgan",
        team: false,
        favorite: false,
        members: ["maya", "alex"],
        unread: 1,
        messages: [
          message(
            "alex",
            "<p>Ready to walk through the onboarding flow? We can jump on a call.</p>",
          ),
        ],
      },
    ],
    pages: [
      {
        id: "brief",
        title: "Onboarding brief",
        shared: ["Launch crew"],
        html: "<h1>A better first five minutes.</h1><p>Help new teammates get from an empty workspace to their first shared project.</p><h2>What success looks like</h2><ul><li>Create a first project with confidence</li><li>Know exactly what to do next</li><li>Keep skipped tasks available on Home</li></ul><h2>Decisions</h2><p>Keep the checklist short. Make the next step clear.</p>",
      },
      {
        id: "qa",
        title: "Release checklist",
        shared: [],
        html: "<h1>Ready to ship</h1><p>Check keyboard navigation, narrow screens and permission states.</p>",
      },
    ],
    tickets: [
      "Build the first-project checklist",
      "Keep skipped tasks on Home",
      "Review onboarding accessibility",
      "Write the welcome copy",
      "Validate the release",
    ].map((title, index) => ({
      id: `ticket-${index}`,
      key: `ORB-${index + 1}`,
      title,
      description:
        "<p>Help new teammates move forward with confidence.</p><h2>Acceptance criteria</h2><ul><li>Works with keyboard and pointer</li><li>Clear loading, empty and error states</li></ul>",
      status: statuses[index],
      priority: index === 0 ? "High" : "Medium",
      assignee: people[index % 3].id,
      sprint: "sprint-1",
      version: "version-1",
      comments: [],
    })),
    sprints: [
      {
        id: "sprint-1",
        name: "Sprint 04 · First impressions",
        start: today(),
        end: "2026-12-15",
      },
    ],
    versions: [
      {
        id: "version-1",
        name: "0.4.0 · Onboarding",
        start: today(),
        end: "2026-12-18",
      },
    ],
    events: [
      {
        id: "review",
        title: "Onboarding review",
        date: today(),
        time: "14:00",
      },
    ],
    repositories: [
      {
        id: "repo-1",
        name: "launch-crew/orbital-web",
        branch: "main",
        team: "Launch crew",
      },
    ],
    pullRequests: [],
    engineeringTasks: seedEngineeringTasks(),
    sessions: [
      engineeringSession(),
      {
        id: "orb-1",
        name: "Plan the onboarding",
        messages: [
          {
            id: "intro",
            author: "orb",
            text: "Hi Maya. I can help connect your brief, conversations and sprint. Ask me to plan the onboarding, draft a ticket, schedule a review, or inspect the repository. This demo uses scripted responses; no model or external service is connected.",
          },
        ],
      },
    ],
    feedback: [],
  };
}
export function readDemo(storage: Pick<Storage, "getItem">): DemoState {
  try {
    const value = JSON.parse(
      storage.getItem(storageKey) || "null",
    ) as DemoState | null;
    if (
      value &&
      [
        value.people,
        value.conversations,
        value.pages,
        value.tickets,
        value.sprints,
        value.versions,
        value.events,
        value.repositories,
        value.sessions,
        value.pullRequests,
        value.feedback,
      ].every(Array.isArray) &&
      value.people.length &&
      value.sessions.length &&
      value.people.every(
        (person) =>
          typeof person?.id === "string" &&
          typeof person?.name === "string" &&
          typeof person?.email === "string",
      ) &&
      value.sessions.every(
        (session) =>
          typeof session?.id === "string" && Array.isArray(session.messages),
      )
    )
      return {
        ...value,
        engineeringTasks: Array.isArray(value.engineeringTasks)
          ? value.engineeringTasks
          : seedEngineeringTasks(),
        pullRequests: value.pullRequests.map((pr) => ({
          ...pr,
          taskId: pr.taskId ?? "onboarding-task",
          repositoryId: pr.repositoryId ?? "repo-1",
          comments: pr.comments ?? [],
          reviewedFiles: pr.reviewedFiles ?? [],
        })),
        sessions: (value.sessions.some(
          (session) => session.id === "engineering-onboarding",
        )
          ? value.sessions
          : [engineeringSession(), ...value.sessions]
        ).map((session) => ({
          ...session,
          messages: session.messages.map((message) =>
            message.phase === "running"
              ? {
                  ...message,
                  phase: "stopped",
                  text: "This demo run was interrupted. Send the request again to continue.",
                }
              : message,
          ),
        })),
      };
  } catch {
    /* A damaged or unavailable browser store starts a fresh demo. */
  }
  return seedDemo();
}

function engineeringSession(): AgentSession {
  const task = seedEngineeringTasks()[0];
  return {
    id: "engineering-onboarding",
    taskId: task.id,
    name: task.title,
    messages: [
      { id: "engineering-request", author: "you", text: task.prompt },
      {
        id: "engineering-result",
        author: "orb",
        text: task.summary,
        activity: task.steps,
        phase: "complete",
        completedSteps: task.steps.length,
        proposal: "pr",
      },
    ],
  };
}
