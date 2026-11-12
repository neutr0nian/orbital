import { Badge } from "@/components/ui/badge";

const priorityStyles: Record<string, string> = {
  low: "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300",
  medium:
    "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-300",
  high: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300",
  urgent:
    "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300",
};
export function TicketPriorityBadge({ priority }: { priority: string }) {
  return (
    <Badge variant="outline" className={priorityStyles[priority.toLowerCase()]}>
      {priority}
    </Badge>
  );
}
