import type { WorkCompletion } from "@teamspace/shared";

export function groupWorkHistory(
  items: WorkCompletion[],
  group: "week" | "sprint",
) {
  const groups = new Map<
    string,
    { label: string; tickets: number; points: number }
  >();
  for (const item of [...items].sort((a, b) =>
    b.completedAt.localeCompare(a.completedAt),
  )) {
    const date = new Date(item.completedAt);
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    const weekKey = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    const key = group === "sprint" ? (item.sprintId ?? "none") : weekKey;
    const label =
      group === "sprint"
        ? (item.sprintName ?? "No sprint")
        : `Week of ${date.toLocaleDateString()}`;
    const total = groups.get(key) ?? { label, tickets: 0, points: 0 };
    groups.set(key, {
      label,
      tickets: total.tickets + 1,
      points: total.points + (item.points ?? 0),
    });
  }
  return Array.from(groups, ([id, total]) => ({ id, ...total }));
}
