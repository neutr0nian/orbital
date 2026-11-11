import { useRealtimeSignal } from "@/hooks/use-realtime-signal";
import { uniqueById } from "@/lib/collections";
import { jsonRequest } from "@/lib/http";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { createContext, useContext, type ReactNode } from "react";
type Notification = {
  id: string;
  kind:
    | "message.created"
    | "call.invited"
    | "call.scheduled"
    | "call.reminder"
    | "call.missed"
    | "call.cancelled";
  callId?: string;
  callStartsAt?: string | null;
  conversationId: string;
  messageId: string;
  parentMessageId?: string | null;
  createdAt: string;
  readAt: string | null;
  actorName: string;
  mentioned?: boolean;
  actorImage: string | null;
  teamName: string | null;
  preview: string;
};
type InboxPage = {
  items: Notification[];
  unreadCount: number;
  nextCursor: string | null;
};
function api<T>(path = "", body?: unknown): Promise<T> {
  return jsonRequest<T>(
    `/notifications${path}`,
    body === undefined ? "GET" : "POST",
    body,
  );
}
function useNotificationState() {
  const cache = useQueryClient();
  const inbox = useInfiniteQuery({
    queryKey: ["notifications"],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api<InboxPage>(pageParam ? `?unread=1&before=${pageParam}` : "?unread=1"),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    refetchInterval: 15000,
    retry: 1,
  });
  function invalidateInbox() {
    void cache.invalidateQueries({ queryKey: ["notifications"] });
    void cache.invalidateQueries({ queryKey: ["chat", "conversations"] });
  }
  const connected = useRealtimeSignal("/notifications/events", {
    onConnected: () => {
      invalidateInbox();
      void cache.invalidateQueries({ queryKey: ["calls"] });
    },
    onSignal: (type) => {
      if (type === "notifications:changed") invalidateInbox();
      void cache.invalidateQueries({ queryKey: ["calls"] });
    },
  });
  const read = useMutation({
    mutationFn: (id: string) => api(`/${id}/read`, {}),
    onSuccess: () =>
      Promise.all([
        cache.invalidateQueries({ queryKey: ["notifications"] }),
        cache.invalidateQueries({ queryKey: ["chat", "conversations"] }),
      ]),
  });
  const readMessages = useMutation({
    mutationFn: (messageIds: string[]) => api("/messages/read", { messageIds }),
    onSuccess: () =>
      Promise.all([
        cache.invalidateQueries({ queryKey: ["notifications"] }),
        cache.invalidateQueries({ queryKey: ["chat", "conversations"] }),
      ]),
  });
  const readAll = useMutation({
    mutationFn: (through: string) => api("/read-all", { through }),
    onSuccess: () =>
      Promise.all([
        cache.invalidateQueries({ queryKey: ["notifications"] }),
        cache.invalidateQueries({ queryKey: ["chat", "conversations"] }),
      ]),
  });
  const items = uniqueById(
    inbox.data?.pages.flatMap((page) => page.items) ?? [],
  );
  const unread = inbox.data?.pages[0]?.unreadCount ?? 0;
  const error = read.error ?? readAll.error ?? readMessages.error;
  return {
    inbox,
    connected,
    items,
    unread,
    read,
    readAll,
    readMessages,
    error,
  };
}
const NotificationsContext = createContext<ReturnType<
  typeof useNotificationState
> | null>(null);
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const value = useNotificationState();
  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  );
}
export function useNotifications() {
  const value = useContext(NotificationsContext);
  if (!value) throw new Error("NotificationsProvider is required");
  return value;
}
