export type AgentTicketDraft = {
  title: string;
  description: string;
  type: "task" | "bug" | "story";
  priority: "low" | "medium" | "high" | "urgent";
  points: number | null;
};
export type AgentRun = {
  id: string;
  provider: "demo" | "openai";
  model: string;
  prompt: string;
  pageId: string;
  teamId: string;
  sprintId: string;
  pageTitle: string;
  teamName: string;
  sprintName: string;
  status:
    "running" | "awaiting_approval" | "completed" | "cancelled" | "failed";
  draft: AgentTicketDraft[];
  result: { id: string; number: number; title: string }[];
  events: { label: string; at: string }[];
  usage: { inputTokens: number; outputTokens: number; requests: number };
  error: string | null;
  revision: number;
  createdAt: string;
};
export type AgentOptions = {
  openaiConfigured: boolean;
  model: string;
  pages: { id: string; title: string }[];
  teams: {
    id: string;
    name: string;
    sprints: { id: string; name: string; status: string }[];
  }[];
};
