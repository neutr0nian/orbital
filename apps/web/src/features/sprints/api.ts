import { jsonRequest } from "@/lib/http";
export { statusLabels, ticketStatuses } from "@teamspace/shared";
export type {
  FixVersion,
  Sprint,
  SprintState,
  SprintTeam,
  Ticket,
} from "@teamspace/shared";
export function sprintApi<T>(
  path = "",
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  return jsonRequest<T>(`/sprints${path}`, method, body, signal);
}
