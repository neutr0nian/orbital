import type { FixVersion, Sprint, Ticket } from "./api";
export type Kind = "tickets" | "sprints" | "versions";
export type View = "board" | Kind;
export type Item = Ticket | Sprint | FixVersion;
export type Editing = { kind: Kind; item?: Item; status?: Ticket["status"] };
export const paths = {
  board: "/sprints/board",
  tickets: "/sprints/tickets",
  sprints: "/sprints",
  versions: "/sprints/versions",
} as const;
export const titles = {
  board: "Board",
  tickets: "Tickets",
  sprints: "Sprints",
  versions: "Fix versions",
};
export const singular = {
  tickets: "ticket",
  sprints: "sprint",
  versions: "fix version",
};
export const descriptions: Record<View, string> = {
  board: "Move tickets through your Team’s workflow.",
  tickets: "Plan, assign, and track your Team’s work.",
  sprints: "Set a goal, start date, and length for each sprint.",
  versions: "Track the versions your Team plans to ship.",
};
