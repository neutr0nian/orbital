import { jsonRequest } from "@/lib/http";
export function callApi<T>(
  path = "",
  method = "GET",
  body?: unknown,
): Promise<T> {
  return jsonRequest<T>(`/calls${path}`, method, body);
}
