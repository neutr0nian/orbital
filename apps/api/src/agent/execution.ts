import { AsyncLocalStorage } from "node:async_hooks";
/** Server-only provenance. HTTP headers and model arguments cannot populate this context. */
export const orbExecution = new AsyncLocalStorage<{
  actorUserId: string;
  turnId: string;
  actionId: string;
}>();
