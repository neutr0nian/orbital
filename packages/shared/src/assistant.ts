import type { ChatDocument } from "./chat-content.js";
export type AssistantContext = {
  pageId?: string;
  conversationId?: string;
  timezone?: string;
  selection?: string;
};
export type AssistantAction = {
  id: string;
  tool: string;
  label: string;
  args: Record<string, unknown>;
  status:
    "pending" | "executing" | "completed" | "failed" | "uncertain" | "rejected";
  policies?: { teamId: string; revision: number }[];
  policyVersion?: string;
  preview?: { label: string; value: string }[];
  result?: unknown;
};
export type AssistantTurn = {
  id: string;
  sessionId: string;
  userId: string;
  userName?: string;
  contextUnavailable?: boolean;
  prompt: string;
  promptContent?: ChatDocument | null;
  status:
    "running" | "completed" | "awaiting_approval" | "failed" | "cancelled";
  answer: string;
  actions: AssistantAction[];
  activity: string[];
  usage: { inputTokens: number; outputTokens: number; requests: number };
  createdAt: string;
};
export type AssistantSession = {
  id: string;
  title: string;
  conversationId: string | null;
  rootMessageId: string | null;
};
