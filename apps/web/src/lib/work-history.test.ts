import { test } from "node:test";
import assert from "node:assert/strict";
import { groupWorkHistory } from "./work-history";
import type { WorkCompletion } from "@teamspace/shared";
const completion = (
  sprintId: string,
  completedAt: string,
  points: number | null,
): WorkCompletion => ({
  ticketId: sprintId,
  teamId: "team",
  title: "Task",
  number: 1,
  points,
  completedAt,
  sprintId,
  sprintName: "Sprint 1",
});
test("same-named sprints stay separate and nullable points count as zero", () => {
  const groups = groupWorkHistory(
    [
      completion("a", "2026-11-02T12:00:00Z", 3),
      completion("b", "2026-11-09T12:00:00Z", null),
    ],
    "sprint",
  );
  assert.deepEqual(
    groups.map(({ id, points }) => ({ id, points })),
    [
      { id: "b", points: 0 },
      { id: "a", points: 3 },
    ],
  );
});
test("weekly grouping totals tickets and points without mutating source order", () => {
  const items = [
    completion("a", "2026-11-03T12:00:00Z", 3),
    completion("b", "2026-11-05T12:00:00Z", 5),
  ];
  const groups = groupWorkHistory(items, "week");
  assert.equal(groups.length, 1);
  assert.equal(groups[0].tickets, 2);
  assert.equal(groups[0].points, 8);
  assert.equal(items[0].sprintId, "a");
});
