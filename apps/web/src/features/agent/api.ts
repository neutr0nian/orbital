import { jsonRequest } from "@/lib/http";
export function assistantApi<T>(
  path = "",
  method = "GET",
  body?: unknown,
): Promise<T> {
  return jsonRequest<T>(`/assistant${path}`, method, body);
}
