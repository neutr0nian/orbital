import type { Ticket } from "./sprints.js";
export type HomeTicket = Pick<
  Ticket,
  "id" | "number" | "title" | "teamId" | "status" | "priority"
> & { teamName: string };
export type HomeSprint = {
  id: string;
  name: string;
  teamId: string;
  teamName: string;
  startDate: string;
  endDate: string;
  total: number;
  done: number;
  points: number;
  donePoints: number;
};
export type HomeDeadline = {
  id: string;
  kind: "sprint" | "version";
  name: string;
  teamId: string;
  teamName: string;
  date: string;
};
export type HomeAgenda = {
  id: string;
  kind: "call" | "event";
  title: string;
  startsAt: string | null;
  date: string | null;
  status?: string;
};
export type HomeSnapshot = {
  stats: {
    myOpen: number;
    teamInProgress: number;
    teamReview: number;
    activeSprints: number;
  };
  myTickets: HomeTicket[];
  sprints: HomeSprint[];
  deadlines: HomeDeadline[];
  agenda: HomeAgenda[];
  generatedAt: string;
};
export type WorkCompletion = {
  ticketId: string;
  teamId: string;
  title: string;
  number: number;
  points: number | null;
  completedAt: string;
  sprintId: string | null;
  sprintName: string | null;
};
export type WorkHistorySnapshot = { items: WorkCompletion[] };
