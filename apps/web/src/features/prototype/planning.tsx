import { TicketPriorityBadge } from "@/components/ticket-priority-badge";
import { useConfirmation } from "./confirmation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { OptionPicker } from "@/components/ui/option-picker";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ProfileAvatar } from "@/components/profile-avatar";
import { useState } from "react";
import { DemoEditor } from "./editor";
import { id, statuses, today, type Ticket, type Milestone } from "./model";
import { useDemo } from "./store";

const options = (values: readonly string[]) =>
  values.map((value) => ({ value, label: value }));
export default function DemoPlanning({
  view,
  selected,
  select,
}: {
  view: string;
  selected?: string;
  select: (id?: string) => void;
}) {
  const { data, setData } = useDemo();
  const { confirm, confirmation } = useConfirmation();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [sprint, setSprint] = useState("");
  const boardSprint = sprint || data.sprints[0]?.id || "";
  const selectedSprint = view === "board" ? boardSprint : sprint;
  const ticket = data.tickets.find((item) => item.id === selected);
  const change = (ticketId: string, patch: Partial<Ticket>) =>
    setData((current) => ({
      ...current,
      tickets: current.tickets.map((item) =>
        item.id === ticketId ? { ...item, ...patch } : item,
      ),
    }));
  const remove = (ids: string[]) => {
    confirm(
      "Delete selected demo tickets? Reset demo can restore the examples.",
      () => {
        setData((current) => ({
          ...current,
          tickets: current.tickets.filter((item) => !ids.includes(item.id)),
        }));
        setSelection([]);
        select();
      },
    );
  };
  if (ticket)
    return (
      <div className="space-y-5 p-5">
        {confirmation}
        <div className="flex items-center justify-between">
          <span className="type-caption text-muted-foreground">
            {ticket.key}
          </span>
          <Button variant="outline" onClick={() => select()}>
            Done
          </Button>
        </div>
        {editing ? (
          <TicketForm
            key={ticket.id}
            ticket={ticket}
            onSave={(value) => {
              change(ticket.id, value);
              setEditing(false);
            }}
          />
        ) : (
          <>
            <h1 className="type-page-title">{ticket.title}</h1>
            <div className="flex flex-wrap items-center gap-3">
              <Badge variant="outline">{ticket.status}</Badge>
              <TicketPriorityBadge priority={ticket.priority} />
              <span>
                {data.people.find((person) => person.id === ticket.assignee)
                  ?.name ?? "Unassigned"}
              </span>
              <Button variant="outline" onClick={() => setEditing(true)}>
                Edit ticket
              </Button>
            </div>
            <div
              className="demo-rich rounded-lg border p-5"
              dangerouslySetInnerHTML={{ __html: ticket.description }}
            />
          </>
        )}
        <h2 className="type-section-title">Comments</h2>
        {ticket.comments.map((comment) => (
          <div key={comment.id} className="flex gap-3">
            <ProfileAvatar
              {...data.people.find((person) => person.id === comment.author)!}
            />
            <div
              className="demo-rich"
              dangerouslySetInnerHTML={{ __html: comment.html }}
            />
          </div>
        ))}
        <DemoEditor
          label="Comment on ticket"
          onSend={(html) =>
            change(ticket.id, {
              comments: [
                ...ticket.comments,
                {
                  id: id(),
                  author: "maya",
                  html,
                  time: new Date().toISOString(),
                },
              ],
            })
          }
        />
        <Button variant="outline" onClick={() => remove([ticket.id])}>
          Delete ticket
        </Button>
      </div>
    );
  if (view === "sprints" || view === "versions")
    return <Milestones kind={view} />;
  const tickets = data.tickets.filter(
    (item) =>
      (view !== "backlog" || item.status === "Backlog") &&
      (!selectedSprint || item.sprint === selectedSprint),
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 p-4 sm:p-6">
      {confirmation}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="type-page-title">
          {view === "board"
            ? "Board"
            : view === "backlog"
              ? "Backlog"
              : "Tickets"}
        </h1>
        <Button onClick={() => setCreating(true)}>+ New ticket</Button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <OptionPicker
          label="Sprint filter"
          className="w-56 max-w-full"
          value={selectedSprint}
          onChange={setSprint}
          options={[
            ...(view === "board" ? [] : [{ value: "", label: "All sprints" }]),
            ...data.sprints.map((item) => ({
              value: item.id,
              label: item.name,
            })),
          ]}
        />
        <span className="type-caption text-muted-foreground">
          {tickets.length} tickets
        </span>
      </div>
      {selection.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
          <span>{selection.length} selected</span>
          {(
            ["status", "priority", "assignee", "sprint", "version"] as const
          ).map((field) => (
            <OptionPicker
              key={field}
              label={`Bulk ${field}`}
              className="w-40"
              value=""
              onChange={(value) => {
                setData((current) => ({
                  ...current,
                  tickets: current.tickets.map((item) =>
                    selection.includes(item.id)
                      ? { ...item, [field]: value }
                      : item,
                  ),
                }));
                setSelection([]);
              }}
              options={
                field === "status"
                  ? options(statuses)
                  : field === "priority"
                    ? options(["Low", "Medium", "High", "Urgent"])
                    : field === "assignee"
                      ? data.people.map((item) => ({
                          value: item.id,
                          label: item.name,
                        }))
                      : data[field === "sprint" ? "sprints" : "versions"].map(
                          (item) => ({ value: item.id, label: item.name }),
                        )
              }
            />
          ))}
          <Button variant="outline" onClick={() => remove(selection)}>
            Delete
          </Button>
        </div>
      )}
      {view === "board" ? (
        <div className="demo-board">
          {statuses
            .filter((status) => status !== "Backlog")
            .map((status) => (
              <section
                key={status}
                className="demo-board-column"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  change(event.dataTransfer.getData("text/plain"), { status });
                }}
              >
                <h2 className="type-label p-3">
                  {status}{" "}
                  <span className="text-muted-foreground">
                    {tickets.filter((item) => item.status === status).length}
                  </span>
                </h2>
                <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-2">
                  {tickets
                    .filter((item) => item.status === status)
                    .map((item) => (
                      <article
                        key={item.id}
                        draggable
                        onDragStart={(event) =>
                          event.dataTransfer.setData("text/plain", item.id)
                        }
                        className="cursor-grab space-y-3 rounded-lg border bg-card p-3 transition-colors hover:bg-accent/30 focus-within:bg-accent/30 active:cursor-grabbing"
                      >
                        <button
                          onClick={() => select(item.id)}
                          className="w-full space-y-2 text-left"
                        >
                          <span className="type-caption block text-muted-foreground">
                            {item.key}
                          </span>
                          <strong className="type-label block">
                            {item.title}
                          </strong>
                        </button>
                        <TicketPriorityBadge priority={item.priority} />
                        {data.people
                          .filter((person) => person.id === item.assignee)
                          .map((person) => (
                            <div
                              key={person.id}
                              className="flex items-center gap-2"
                            >
                              <ProfileAvatar {...person} size="sm" />
                              <span className="type-caption">
                                {person.name}
                              </span>
                            </div>
                          ))}
                      </article>
                    ))}
                </div>
              </section>
            ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b">
                <th className="p-3">
                  <input
                    type="checkbox"
                    aria-label="Select all tickets"
                    checked={
                      tickets.length > 0 &&
                      tickets.every((item) => selection.includes(item.id))
                    }
                    onChange={(event) =>
                      setSelection(
                        event.target.checked
                          ? tickets.map((item) => item.id)
                          : [],
                      )
                    }
                  />
                </th>
                {["Ticket", "Status", "Priority", "Assignee", "Sprint"].map(
                  (label) => (
                    <th className="p-3" key={label}>
                      {label}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {tickets.map((item) => (
                <tr
                  key={item.id}
                  className="border-b last:border-0 hover:bg-accent/30"
                >
                  <td className="p-3">
                    <input
                      type="checkbox"
                      aria-label={`Select ${item.key}`}
                      checked={selection.includes(item.id)}
                      onChange={(event) =>
                        setSelection(
                          event.target.checked
                            ? [...selection, item.id]
                            : selection.filter((value) => value !== item.id),
                        )
                      }
                    />
                  </td>
                  <td className="p-3">
                    <button
                      onClick={() => select(item.id)}
                      className="text-left"
                    >
                      <span className="type-caption block text-muted-foreground">
                        {item.key}
                      </span>
                      {item.title}
                    </button>
                  </td>
                  <td className="p-3">
                    <Badge variant="outline">{item.status}</Badge>
                  </td>
                  <td className="p-3">
                    <TicketPriorityBadge priority={item.priority} />
                  </td>
                  <td className="p-3">
                    {data.people.find((person) => person.id === item.assignee)
                      ?.name ?? "Unassigned"}
                  </td>
                  <td className="p-3">
                    {data.sprints.find((value) => value.id === item.sprint)
                      ?.name ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Create ticket</DialogTitle>
          </DialogHeader>
          <TicketForm
            ticket={{
              id: id(),
              key: `ORB-${data.tickets.length + 1}`,
              title: "",
              description: "",
              status: "Backlog",
              priority: "Medium",
              assignee: "maya",
              sprint: data.sprints[0]?.id ?? "",
              version: data.versions[0]?.id ?? "",
              comments: [],
            }}
            onSave={(value) => {
              setData((current) => ({
                ...current,
                tickets: [...current.tickets, value],
              }));
              setCreating(false);
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
function TicketForm({
  ticket,
  onSave,
}: {
  ticket: Ticket;
  onSave: (value: Ticket) => void;
}) {
  const { data } = useDemo();
  const [value, setValue] = useState(ticket);
  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (value.title.trim()) onSave({ ...value, title: value.title.trim() });
      }}
    >
      <Field>
        <FieldLabel htmlFor="demo-ticket-title">Title</FieldLabel>
        <Input
          id="demo-ticket-title"
          required
          value={value.title}
          onChange={(event) =>
            setValue({ ...value, title: event.target.value })
          }
        />
      </Field>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <Field>
          <FieldLabel>Description</FieldLabel>
          <DemoEditor
            initial={ticket.description}
            label="Ticket description"
            onChange={(description) =>
              setValue((current) => ({ ...current, description }))
            }
          />
        </Field>
        <aside className="grid min-w-0 gap-4">
          {(
            ["status", "priority", "assignee", "sprint", "version"] as const
          ).map((field) => (
            <Field key={field}>
              <FieldLabel>{field[0].toUpperCase() + field.slice(1)}</FieldLabel>
              <OptionPicker
                searchable={field === "assignee"}
                label={field}
                value={value[field]}
                onChange={(next) =>
                  setValue((current) => ({ ...current, [field]: next }))
                }
                options={
                  field === "status"
                    ? options(statuses)
                    : field === "priority"
                      ? options(["Low", "Medium", "High", "Urgent"])
                      : field === "assignee"
                        ? [
                            { value: "", label: "Unassigned" },
                            ...data.people.map((item) => ({
                              value: item.id,
                              label: item.name,
                            })),
                          ]
                        : [
                            { value: "", label: "None" },
                            ...data[
                              field === "sprint" ? "sprints" : "versions"
                            ].map((item) => ({
                              value: item.id,
                              label: item.name,
                            })),
                          ]
                }
              />
            </Field>
          ))}
        </aside>
      </div>
      <Button type="submit">Save ticket</Button>
    </form>
  );
}
function Milestones({ kind }: { kind: "sprints" | "versions" }) {
  const { data, setData } = useDemo();
  const { confirm, confirmation } = useConfirmation();
  const [editing, setEditing] = useState<Milestone | null>(null);
  return (
    <div className="space-y-5 p-6">
      {confirmation}
      <div className="flex items-center justify-between">
        <h1 className="type-page-title">
          {kind === "sprints" ? "Sprints" : "Fix versions"}
        </h1>
        <Button
          onClick={() =>
            setEditing({ id: id(), name: "", start: today(), end: today() })
          }
        >
          Create {kind === "sprints" ? "sprint" : "version"}
        </Button>
      </div>
      {data[kind].map((item) => (
        <div
          key={item.id}
          className="flex flex-wrap items-center gap-4 rounded-lg border p-4"
        >
          <div className="flex-1">
            <h2>{item.name}</h2>
            <p className="type-caption text-muted-foreground">
              {item.start} – {item.end}
            </p>
          </div>
          <Button variant="outline" onClick={() => setEditing(item)}>
            Edit
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              confirm(`Delete ${item.name}?`, () =>
                setData((current) => ({
                  ...current,
                  [kind]: current[kind].filter((value) => value.id !== item.id),
                  tickets: current.tickets.map((ticket) => ({
                    ...ticket,
                    [kind === "sprints" ? "sprint" : "version"]:
                      ticket[kind === "sprints" ? "sprint" : "version"] ===
                      item.id
                        ? ""
                        : ticket[kind === "sprints" ? "sprint" : "version"],
                  })),
                })),
              );
            }}
          >
            Delete
          </Button>
        </div>
      ))}
      <Dialog
        open={!!editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {kind === "sprints" ? "Sprint" : "Fix version"}
            </DialogTitle>
          </DialogHeader>
          {editing && (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (editing.end < editing.start) return;
                setData((current) => ({
                  ...current,
                  [kind]: [
                    ...current[kind].filter((item) => item.id !== editing.id),
                    editing,
                  ],
                }));
                setEditing(null);
              }}
            >
              <Field>
                <FieldLabel htmlFor="milestone-name">Name</FieldLabel>
                <Input
                  id="milestone-name"
                  required
                  value={editing.name}
                  onChange={(event) =>
                    setEditing({ ...editing, name: event.target.value })
                  }
                />
              </Field>
              {(["start", "end"] as const).map((field) => (
                <Field key={field}>
                  <FieldLabel htmlFor={field}>{field}</FieldLabel>
                  <Input
                    id={field}
                    type="date"
                    required
                    min={field === "end" ? editing.start : undefined}
                    value={editing[field]}
                    onChange={(event) =>
                      setEditing({ ...editing, [field]: event.target.value })
                    }
                  />
                </Field>
              ))}
              <Button type="submit">Save</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
