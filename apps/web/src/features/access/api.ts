import { jsonRequest } from "@/lib/http";
export type { PlatformAccess as Access } from "@teamspace/shared";
export function accessApi<T>(
  path = "",
  method = "GET",
  body?: unknown,
): Promise<T> {
  return jsonRequest<T>(`${path}`, method, body);
}
