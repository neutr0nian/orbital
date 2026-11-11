import { jsonRequest } from "@/lib/http";
import type { ChatDocument } from "@teamspace/shared";
export type Conversation = {
  id: string;
  kind: "team" | "direct";
  favorite?: boolean;
  unreadCount: number;
  teamId: string | null;
  name: string;
  role: "admin" | "member" | "participant";
  userId?: string;
  presence?: "online" | "away" | "offline";
  lastSeenAt?: string | null;
  email?: string;
  image?: string | null;
};
export type Member = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "member";
  image?: string | null;
};
export type Team = {
  id: string;
  name: string;
  description: string;
  role: "admin" | "member";
  image?: string | null;
  members: Member[];
};
export type Message = {
  assistantActionId?: string | null;
  assistantTurnId?: string | null;
  id: string;
  body: string;
  content?: ChatDocument | null;
  authorId: string;
  authorName: string;
  authorImage?: string | null;
  createdAt: string;
  parentMessageId: string | null;
  replyCount: number;
  pinned?: boolean;
};
export type Page = { messages: Message[]; hasMore: boolean };
export function api<T>(
  path = "",
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  return jsonRequest<T>(`/chat${path}`, method, body, signal);
}
