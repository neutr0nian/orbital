import type { ChatDocument } from "./chat-content.js";
export const sprintStatuses = ["planned", "active", "completed"] as const;
export const versionStatuses = ["unreleased", "released"] as const;
export const ticketTypes = ["task", "bug", "story"] as const;
export const ticketPriorities = ["low", "medium", "high", "urgent"] as const;
export const ticketStatuses = [
  "backlog",
  "planned",
  "in_progress",
  "review",
  "done",
] as const;
export const statusLabels: Record<(typeof ticketStatuses)[number], string> = {
  backlog: "Backlog",
  planned: "Planned",
  in_progress: "In progress",
  review: "Review",
  done: "Done",
};
export type Sprint = {
  id: string;
  teamId: string;
  name: string;
  goal: string;
  startDate: string;
  durationDays: number;
  status: (typeof sprintStatuses)[number];
  revision: number;
};
export type FixVersion = {
  id: string;
  teamId: string;
  name: string;
  description: string;
  releaseDate: string | null;
  status: (typeof versionStatuses)[number];
  revision: number;
};
export type Ticket = {
  id: string;
  number: number;
  teamId: string;
  title: string;
  description: string;
  descriptionContent?: ChatDocument | null;
  type: (typeof ticketTypes)[number];
  status: (typeof ticketStatuses)[number];
  priority: (typeof ticketPriorities)[number];
  points: number | null;
  assigneeId: string | null;
  sprintId: string | null;
  fixVersionId: string | null;
  revision: number;
  updatedAt: string;
};
export type SprintTeam = { id: string; name: string; role: "admin" | "member" };
export type SprintState = {
  sprints: Sprint[];
  versions: FixVersion[];
  members: { id: string; name: string; email: string; image?: string | null }[];
};

export type TicketComment = {
  id: string;
  ticketId: string;
  authorId: string;
  authorName: string;
  authorImage: string | null;
  body: string;
  content: ChatDocument | null;
  createdAt: string;
};
