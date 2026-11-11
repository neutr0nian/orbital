import { ApiError } from "./http";
/** Access denials, validation errors and conflicts require user action, not automatic retries. */
export function shouldRetryQuery(failureCount: number, error: Error): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500)
    return false;
  return failureCount < 3;
}
