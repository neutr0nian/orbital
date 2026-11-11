import { ticketPriorities } from "@teamspace/shared";
import type { SprintState } from "./api";
import { statusLabels, ticketStatuses } from "./api";
export const bulkFields = [
  { value: "status", label: "Status", initial: "planned" },
  { value: "priority", label: "Priority", initial: "medium" },
  { value: "assigneeId", label: "Assignee", initial: "none" },
  { value: "sprintId", label: "Sprint", initial: "none" },
  { value: "fixVersionId", label: "Fix version", initial: "none" },
] as const;
export type BulkField = (typeof bulkFields)[number]["value"];
export function bulkField(value: string) {
  return bulkFields.find((field) => field.value === value);
}
export function bulkOptionsFor(field: BulkField, state?: SprintState) {
  switch (field) {
    case "status":
      return ticketStatuses.map((value) => ({
        value,
        label: statusLabels[value],
      }));
    case "priority":
      return ticketPriorities.map((value) => ({
        value,
        label: value,
      }));
    case "assigneeId":
      return [
        { value: "none", label: "Unassigned" },
        ...(state?.members ?? []).map((member) => ({
          value: member.id,
          label: member.name,
        })),
      ];
    case "sprintId":
      return [
        { value: "none", label: "None" },
        ...(state?.sprints ?? []).map((sprint) => ({
          value: sprint.id,
          label: sprint.name,
        })),
      ];
    case "fixVersionId":
      return [
        { value: "none", label: "None" },
        ...(state?.versions ?? []).map((version) => ({
          value: version.id,
          label: version.name,
        })),
      ];
  }
}
