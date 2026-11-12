import { id, type DemoState } from "../model";
import type { EngineeringTask } from "./types";
export function openPullRequest(
  current: DemoState,
  task: EngineeringTask,
): DemoState {
  const repository = current.repositories.find(
    (item) => item.id === task.repositoryId,
  );
  if (
    !repository ||
    repository.scope === "read" ||
    current.pullRequests.some((pr) => pr.taskId === task.id)
  )
    return current;
  return {
    ...current,
    pullRequests: [
      ...current.pullRequests,
      {
        id: id(),
        title: task.title,
        status: "Open",
        repositoryId: task.repositoryId,
        taskId: task.id,
        diff: task.files.map((file) => file.path).join("\n"),
        comments: [],
        reviewedFiles: [],
      },
    ],
  };
}
export function approveReview(current: DemoState, prId: string): DemoState {
  const pr = current.pullRequests.find((item) => item.id === prId);
  const task = current.engineeringTasks.find((item) => item.id === pr?.taskId);
  if (
    !pr ||
    !task ||
    pr.status !== "Open" ||
    !task.files.every((file) => pr.reviewedFiles?.includes(file.path))
  )
    return current;
  return {
    ...current,
    pullRequests: current.pullRequests.map((item) =>
      item.id === prId ? { ...item, status: "Approved" } : item,
    ),
  };
}
export function mergePullRequest(current: DemoState, prId: string): DemoState {
  const pr = current.pullRequests.find((item) => item.id === prId);
  const repository = current.repositories.find(
    (item) => item.id === pr?.repositoryId,
  );
  const task = current.engineeringTasks.find((item) => item.id === pr?.taskId);
  if (
    !pr ||
    !task ||
    !task.files.every((file) => pr.reviewedFiles?.includes(file.path)) ||
    pr.status !== "Approved" ||
    !repository ||
    repository.scope === "read"
  )
    return current;
  return {
    ...current,
    pullRequests: current.pullRequests.map((item) =>
      item.id === prId ? { ...item, status: "Merged" } : item,
    ),
    engineeringTasks: current.engineeringTasks.map((item) =>
      item.id === pr.taskId ? { ...item, status: "completed" } : item,
    ),
  };
}

/** Changing the reviewed file set invalidates an earlier approval. */
export function toggleReviewedFile(
  current: DemoState,
  prId: string,
  path: string,
): DemoState {
  const pr = current.pullRequests.find((item) => item.id === prId);
  const task = current.engineeringTasks.find((item) => item.id === pr?.taskId);
  if (
    !pr ||
    pr.status === "Merged" ||
    !task?.files.some((file) => file.path === path)
  )
    return current;
  const reviewed = pr.reviewedFiles ?? [];
  const viewed = reviewed.includes(path);
  return {
    ...current,
    pullRequests: current.pullRequests.map((item) =>
      item.id === pr.id
        ? {
            ...item,
            status: item.status === "Approved" ? "Open" : item.status,
            reviewedFiles: viewed
              ? reviewed.filter((file) => file !== path)
              : [...reviewed, path],
          }
        : item,
    ),
  };
}
