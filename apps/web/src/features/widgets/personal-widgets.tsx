import { LoadingSkeleton, OrbitalLoader } from "@/components/loading";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CallAgenda } from "@/features/calls/calls-page";
import { useCalls } from "@/features/calls/calls-provider";
import { jsonRequest } from "@/lib/http";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Plus,
  StickyNote,
  Trash2,
} from "lucide-react";
import { useState } from "react";
type Kind = "todo" | "note" | "event";
type Item = {
  id: string;
  kind: Kind;
  title: string;
  body: string;
  date: string | null;
  completed: boolean;
  revision: number;
};
const names = { todo: "To-do", note: "Notes", event: "Calendar" };
const dateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function request<T>(path = "", method = "GET", body?: unknown): Promise<T> {
  return jsonRequest<T>(`/widgets${path}`, method, body);
}
const defaultKinds: readonly Kind[] = ["todo", "note", "event"];
export function PersonalWidgets({
  kinds = defaultKinds,
  layout = "compact",
}: {
  kinds?: readonly Kind[];
  layout?: "compact" | "full";
}) {
  const cache = useQueryClient();
  const calls = useCalls();
  const callDates = new Set(
    (calls.list.data?.items ?? [])
      .filter((c) => c.startsAt && !["ended", "cancelled"].includes(c.status))
      .map((c) => dateKey(new Date(c.startsAt!))),
  );
  const data = useQuery({
    queryKey: ["personal-widgets"],
    queryFn: () => request<{ items: Item[] }>(),
    refetchOnWindowFocus: true,
  });
  const [draft, setDraft] = useState<{ kind: Kind; item?: Item } | null>(null),
    [deleting, setDeleting] = useState<Item | null>(null);
  const [title, setTitle] = useState(""),
    [body, setBody] = useState(""),
    [date, setDate] = useState(dateKey(new Date()));
  const [day, setDay] = useState(dateKey(new Date())),
    [month, setMonth] = useState(
      () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    );
  const mutation = useMutation({
    mutationFn: ({
      path,
      method,
      body,
    }: {
      path?: string;
      method: string;
      body?: unknown;
    }) => request(path, method, body),
    onSuccess: async () => {
      setDraft(null);
      setDeleting(null);
      await cache.invalidateQueries({ queryKey: ["personal-widgets"] });
    },
  });
  function edit(kind: Kind, item?: Item) {
    mutation.reset();
    setTitle(item?.title ?? "");
    setBody(item?.body ?? "");
    setDate(item?.date ?? day);
    setDraft({ kind, item });
  }
  const items = data.data?.items ?? [];
  const offset = (month.getDay() + 6) % 7,
    days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  return (
    <>
      {data.isPending ? (
        <LoadingSkeleton rows={4} label="Loading personal widgets" />
      ) : data.isError ? (
        <div role="alert" className="space-y-2 type-body">
          <p>Unable to load widgets.</p>
          <Button variant="outline" onClick={() => void data.refetch()}>
            Retry
          </Button>
        </div>
      ) : (
        kinds.map((kind) => {
          const Icon =
            kind === "todo"
              ? CheckSquare
              : kind === "note"
                ? StickyNote
                : CalendarDays;
          const visible = items.filter(
            (i) => i.kind === kind && (kind !== "event" || i.date === day),
          );
          return (
            <section
              key={kind}
              aria-label={names[kind]}
              className="space-y-3 rounded-lg border bg-background p-3"
            >
              <header className="flex items-center justify-between gap-2">
                <h3 className="type-label flex items-center gap-2">
                  <Icon className="size-4 text-muted-foreground" />
                  {names[kind]}
                </h3>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Add ${kind === "event" ? "event" : kind === "note" ? "note" : "task"}`}
                  onClick={() => edit(kind)}
                >
                  <Plus />
                </Button>
              </header>
              {kind === "event" && (
                <>
                  <div className="flex items-center justify-between gap-1">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Previous month"
                      onClick={() =>
                        setMonth(
                          new Date(
                            month.getFullYear(),
                            month.getMonth() - 1,
                            1,
                          ),
                        )
                      }
                    >
                      <ChevronLeft />
                    </Button>
                    <span className="type-label">
                      {month.toLocaleDateString(undefined, {
                        month: "long",
                        year: "numeric",
                      })}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Next month"
                      onClick={() =>
                        setMonth(
                          new Date(
                            month.getFullYear(),
                            month.getMonth() + 1,
                            1,
                          ),
                        )
                      }
                    >
                      <ChevronRight />
                    </Button>
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                      <span
                        key={i}
                        className="type-caption text-center text-muted-foreground"
                      >
                        {d}
                      </span>
                    ))}
                    {Array.from({ length: offset }, (_, i) => (
                      <span key={`blank-${i}`} />
                    ))}
                    {Array.from({ length: days }, (_, i) => {
                      const key = dateKey(
                        new Date(month.getFullYear(), month.getMonth(), i + 1),
                      );
                      return (
                        <button
                          key={key}
                          type="button"
                          aria-label={new Date(
                            month.getFullYear(),
                            month.getMonth(),
                            i + 1,
                          ).toLocaleDateString(undefined, {
                            dateStyle: "full",
                          })}
                          aria-pressed={day === key}
                          onClick={() => setDay(key)}
                          className={`relative ${layout === "full" ? "h-16 sm:h-24" : "aspect-square"} rounded-md type-caption hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring ${day === key ? "bg-primary text-primary-foreground hover:bg-primary/90" : ""} ${key === dateKey(new Date()) ? "font-semibold ring-1 ring-inset ring-border" : ""}`}
                        >
                          {i + 1}
                          {(callDates.has(key) ||
                            items.some(
                              (item) =>
                                item.kind === "event" && item.date === key,
                            )) && (
                            <span
                              aria-hidden="true"
                              className="absolute bottom-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-current"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <p className="type-caption text-muted-foreground">
                    {new Date(`${day}T12:00:00`).toLocaleDateString(undefined, {
                      dateStyle: "medium",
                    })}{" "}
                  </p>
                </>
              )}
              {kind === "event" && <CallAgenda day={day} />}
              {!visible.length && (
                <p className="type-caption text-muted-foreground">
                  {kind === "todo"
                    ? "No tasks yet."
                    : kind === "note"
                      ? "No notes yet."
                      : "No all-day events on this day."}
                </p>
              )}
              <ul className="space-y-2">
                {visible.map((item) => (
                  <li
                    key={item.id}
                    className="group flex min-w-0 items-start gap-2 rounded-md p-1 hover:bg-accent/40"
                  >
                    {kind === "todo" && (
                      <input
                        type="checkbox"
                        aria-label={`Complete ${item.title}`}
                        checked={item.completed}
                        disabled={mutation.isPending}
                        className="mt-1 size-4 shrink-0 accent-current"
                        onChange={(e) =>
                          mutation.mutate({
                            path: `/${item.id}`,
                            method: "PATCH",
                            body: {
                              completed: e.target.checked,
                              revision: item.revision,
                            },
                          })
                        }
                      />
                    )}
                    <button
                      className="min-w-0 flex-1 text-left"
                      onClick={() => edit(kind, item)}
                    >
                      <span
                        className={`type-body block break-words ${item.completed ? "text-muted-foreground line-through" : ""}`}
                      >
                        {item.title}
                      </span>
                      {kind !== "todo" && item.body && (
                        <span className="type-caption line-clamp-2 break-words text-muted-foreground">
                          {item.body}
                        </span>
                      )}
                    </button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Delete ${item.title}`}
                      onClick={() => {
                        mutation.reset();
                        setDeleting(item);
                      }}
                    >
                      <Trash2 className="size-3" />
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
      {mutation.error && !draft && !deleting && (
        <p role="alert" className="type-caption text-destructive">
          {mutation.error.message}
        </p>
      )}
      <Dialog
        open={!!draft}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setDraft(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {draft?.item ? "Edit" : "New"}{" "}
              {draft?.kind === "event"
                ? "event"
                : draft?.kind === "note"
                  ? "note"
                  : "task"}
            </DialogTitle>
            <DialogDescription>
              Private to your Orbital account.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft) return;
              mutation.mutate({
                path: draft.item ? `/${draft.item.id}` : "",
                method: draft.item ? "PATCH" : "POST",
                body: {
                  title,
                  body,
                  date: draft.kind === "event" ? date : null,
                  ...(draft.item
                    ? { revision: draft.item.revision }
                    : { kind: draft.kind }),
                },
              });
            }}
          >
            <label className="type-label block space-y-1">
              Title
              <Input
                autoFocus
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            {draft?.kind === "event" && (
              <label className="type-label block space-y-1">
                Date
                <Input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
            )}
            <label className="type-label block space-y-1">
              {draft?.kind === "note" ? "Note" : "Details"}
              <Textarea
                maxLength={20000}
                rows={5}
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
            </label>
            {mutation.error && (
              <p role="alert" className="type-body text-destructive">
                {mutation.error.message}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={mutation.isPending}
                onClick={() => setDraft(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={mutation.isPending || !title.trim()}
              >
                {mutation.isPending && <OrbitalLoader className="size-4" />}Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setDeleting(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Delete{" "}
              {deleting?.kind === "note"
                ? "note"
                : deleting?.kind === "event"
                  ? "event"
                  : "task"}
              ?
            </DialogTitle>
            <DialogDescription>
              This permanently removes “{deleting?.title}”.
            </DialogDescription>
          </DialogHeader>
          {mutation.error && (
            <p role="alert" className="type-body text-destructive">
              {mutation.error.message}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => setDeleting(null)}
            >
              Cancel
            </Button>
            <Button
              disabled={mutation.isPending}
              onClick={() =>
                deleting &&
                mutation.mutate({
                  path: `/${deleting.id}?revision=${deleting.revision}`,
                  method: "DELETE",
                })
              }
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
