import { Badge } from "@/components/ui/badge";
import { statusLabels, type Ticket } from "./api";
const ticketStatusStyles: Record<Ticket["status"], string> = {
  backlog:
    "border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  planned:
    "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-300",
  in_progress:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300",
  review:
    "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900 dark:bg-violet-950 dark:text-violet-300",
  done: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300",
};
export function TicketStatusBadge({ status }: { status: Ticket["status"] }) {
  return (
    <Badge
      variant="outline"
      className={`rounded-full ${ticketStatusStyles[status]}`}
    >
      {statusLabels[status]}
    </Badge>
  );
}
