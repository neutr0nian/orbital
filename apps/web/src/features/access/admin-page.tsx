import type { AccessBudget, PlatformAccess } from "@teamspace/shared";
import { LoadingSkeleton, OrbitalLoader } from "@/components/loading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useAccess } from "./access-gate";
import { accessApi as api } from "./api";

type Limits = AccessBudget;
type Entry = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  company: string | null;
  reason: string | null;
  status: "pending" | "accepted" | "rejected";
  createdAt: string;
};
type Person = PlatformAccess & { id: string; name: string; email: string };

type Feedback = {
  id: string;
  name: string;
  email: string;
  category: string;
  message: string;
  createdAt: string;
};
type Credential = { userId: string; email: string; temporaryPassword: string };
function accessLabel(person: Person) {
  if (person.disabled) return "Disabled";
  if (person.kind === "member") return "Member";
  if (new Date(person.expiresAt).getTime() <= Date.now()) return "Expired";
  return "Guest";
}
function date(value: string | null) {
  return value
    ? new Date(value).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "No expiry";
}

export default function AdminPage() {
  const access = useAccess();
  if (access.isPending)
    return <LoadingSkeleton variant="table" label="Loading administration" />;
  if (access.error)
    return (
      <div className="space-y-3 p-6">
        <p role="alert" className="type-body">
          {access.error.message}
        </p>
        <Button variant="outline" onClick={() => void access.refetch()}>
          Try again
        </Button>
      </div>
    );
  if (!access.data.admin)
    return (
      <div className="space-y-2 p-6">
        <h1 className="type-page-title">Administration</h1>
        <p className="type-body text-muted-foreground">
          This area is available to platform administrators.
        </p>
      </div>
    );
  return <AdminWorkspace />;
}
function AdminWorkspace() {
  const cache = useQueryClient();
  const [tab, setTab] = useState<"waitlist" | "users" | "feedback">("waitlist");
  const [editing, setEditing] = useState<{
    entry?: Entry;
    person?: Person;
  } | null>(null);
  const [credential, setCredential] = useState<Credential | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const waitlist = useQuery({
    queryKey: ["admin", "waitlist"],
    queryFn: () => api<{ entries: Entry[] }>("/admin/waitlist"),
  });
  const users = useQuery({
    queryKey: ["admin", "users"],
    queryFn: () => api<{ users: Person[] }>("/admin/users"),
  });
  const orb = useQuery({
    queryKey: ["admin", "orb"],
    queryFn: () =>
      api<{
        enabled: boolean;
        dailyRequests: number;
        requests: number;
        input_tokens: string;
        output_tokens: string;
      }>("/admin/orb"),
  });
  const feedback = useQuery({
    queryKey: ["admin", "feedback"],
    queryFn: () => api<{ feedback: Feedback[] }>("/admin/feedback"),
  });
  const current = { waitlist, users, feedback }[tab];
  async function reject(entry: Entry) {
    setBusy(entry.id);
    setError("");
    try {
      await api(`/admin/waitlist/${entry.id}/reject`, "POST", {});
      await cache.invalidateQueries({ queryKey: ["admin", "waitlist"] });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to update this request.",
      );
    } finally {
      setBusy(null);
    }
  }
  async function toggleOrb() {
    const settings = orb.data;
    if (!settings) return;
    setBusy("orb");
    setError("");
    try {
      await api("/admin/orb", "PATCH", {
        enabled: !settings.enabled,
        dailyRequests: settings.dailyRequests,
      });
      await orb.refetch();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to change Orb availability.",
      );
    } finally {
      setBusy(null);
    }
  }
  async function prepareDemo(person: Person) {
    setBusy(person.id);
    setError("");
    try {
      await api(`/admin/users/${person.id}/prepare-demo`, "POST", {});
      await cache.invalidateQueries({
        queryKey: ["admin", "users"],
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to prepare demo.");
    } finally {
      setBusy(null);
    }
  }
  async function resetPassword(person: Person) {
    setBusy(person.id);
    setError("");
    try {
      setCredential(
        await api<Credential>(
          `/admin/users/${person.id}/reset-password`,
          "POST",
          {},
        ),
      );
      await cache.invalidateQueries({
        queryKey: ["admin", "users"],
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to reset password.");
    } finally {
      setBusy(null);
    }
  }
  const pending =
    waitlist.data?.entries.filter((entry) => entry.status === "pending")
      .length ?? 0;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <header className="space-y-2">
        <h1 className="type-page-title">Administration</h1>
        <p className="type-body text-muted-foreground">
          Review early access, manage guest limits, and hear from your users.
        </p>
      </header>
      {orb.data && (
        <section
          className="flex flex-wrap items-center gap-3 rounded-lg border p-4"
          aria-label="Orb operator controls"
        >
          <div className="mr-auto">
            <p className="type-label">Orb usage today</p>
            <p className="type-caption text-muted-foreground">
              {orb.data.requests} / {orb.data.dailyRequests} provider requests ·{" "}
              {orb.data.input_tokens} input tokens · {orb.data.output_tokens}{" "}
              output tokens
            </p>
          </div>
          <Button
            variant="outline"
            disabled={busy === "orb"}
            onClick={toggleOrb}
          >
            {orb.data.enabled ? "Pause Orb" : "Resume Orb"}
          </Button>
        </section>
      )}
      <div
        className="flex flex-wrap gap-2"
        role="tablist"
        aria-label="Administration"
      >
        {(
          [
            ["waitlist", `Waitlist${pending ? ` · ${pending}` : ""}`],
            ["users", "Users"],
            ["feedback", "Feedback"],
          ] as const
        ).map(([value, label]) => (
          <Button
            key={value}
            role="tab"
            aria-selected={tab === value}
            variant={tab === value ? "secondary" : "ghost"}
            onClick={() => setTab(value)}
          >
            {label}
          </Button>
        ))}
      </div>
      {error && (
        <p role="alert" className="type-body text-destructive">
          {error}
        </p>
      )}
      {current.isPending ? (
        <LoadingSkeleton variant="table" label={`Loading ${tab}`} />
      ) : current.error ? (
        <div className="space-y-3">
          <p role="alert" className="type-body">
            {current.error.message}
          </p>
          <Button variant="outline" onClick={() => void current.refetch()}>
            Try again
          </Button>
        </div>
      ) : tab === "waitlist" ? (
        <div className="overflow-hidden rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead>Request</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {waitlist.data?.entries.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell>
                    <p className="type-label">
                      {entry.firstName} {entry.lastName}
                    </p>
                    <p className="type-caption text-muted-foreground">
                      {entry.email}
                    </p>
                    {entry.company && (
                      <p className="type-caption text-muted-foreground">
                        {entry.company}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="max-w-sm whitespace-normal">
                    <p className="type-body">{entry.reason || "—"}</p>
                  </TableCell>
                  <TableCell className="type-caption text-muted-foreground">
                    {date(entry.createdAt)}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{entry.status}</Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      {entry.status === "pending" && (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy === entry.id}
                            onClick={() => void reject(entry)}
                          >
                            Decline
                          </Button>
                          <Button
                            size="sm"
                            disabled={busy === entry.id}
                            onClick={() => setEditing({ entry })}
                          >
                            Review access
                          </Button>
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {!waitlist.data?.entries.length && (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="py-10 text-center text-muted-foreground"
                  >
                    No waitlist requests yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      ) : tab === "users" ? (
        <div className="overflow-hidden rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Access</TableHead>
                <TableHead>Expires</TableHead>
                <TableHead>Usage / limit</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.data?.users.map((person) => (
                <TableRow key={person.id}>
                  <TableCell>
                    <p className="type-label">{person.name}</p>
                    <p className="type-caption text-muted-foreground">
                      {person.email}
                    </p>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{accessLabel(person)}</Badge>
                    {person.requiresPasswordChange && (
                      <p className="type-caption mt-1 text-muted-foreground">
                        Password change required
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="type-caption text-muted-foreground">
                    {date(person.expiresAt)}
                  </TableCell>
                  <TableCell>
                    {person.kind === "guest" ? (
                      <div className="type-caption space-y-1 text-muted-foreground">
                        <p>
                          Orb chats {person.usage.orbChats} /{" "}
                          {person.limits.orbChats}
                        </p>
                        <p>
                          Orb messages {person.usage.orbMessages} /{" "}
                          {person.limits.orbMessages}
                        </p>
                        <p>
                          Pages {person.usage.pages} / {person.limits.pages}
                        </p>
                      </div>
                    ) : (
                      <span className="type-caption text-muted-foreground">
                        Standard access
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {person.kind === "guest" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setEditing({ person })}
                      >
                        Manage access
                      </Button>
                    )}
                    {person.kind === "guest" && !person.demoTeamId && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy === person.id}
                        onClick={() => prepareDemo(person)}
                      >
                        Prepare demo
                      </Button>
                    )}
                    {person.kind === "guest" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy === person.id}
                        onClick={() => resetPassword(person)}
                      >
                        Reset password
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {!users.data?.users.length && (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="py-10 text-center text-muted-foreground"
                  >
                    No users yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="grid gap-3">
          {feedback.data?.feedback.map((item) => (
            <article key={item.id} className="space-y-3 rounded-lg border p-4">
              <header className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="type-label">{item.name}</p>
                  <p className="type-caption text-muted-foreground">
                    {item.email}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{item.category}</Badge>
                  <time className="type-caption text-muted-foreground">
                    {date(item.createdAt)}
                  </time>
                </div>
              </header>
              <p className="type-body whitespace-pre-wrap break-words">
                {item.message}
              </p>
            </article>
          ))}
          {!feedback.data?.feedback.length && (
            <p className="type-body rounded-lg border p-8 text-center text-muted-foreground">
              No feedback yet.
            </p>
          )}
        </div>
      )}
      {editing && (
        <AccessDialog
          key={editing.entry?.id ?? editing.person?.id}
          {...editing}
          onClose={() => setEditing(null)}
          onSaved={(result) => {
            setEditing(null);
            if (result) setCredential(result);
            void cache.invalidateQueries({ queryKey: ["admin"] });
          }}
        />
      )}
      <Dialog
        open={!!credential}
        onOpenChange={(open) => {
          if (!open) setCredential(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Guest account ready</DialogTitle>
            <DialogDescription>
              These temporary credentials are shown once. Share them privately
              with the accepted user. They must choose a new password before
              using Orbital.
            </DialogDescription>
          </DialogHeader>
          {credential && (
            <div className="space-y-4">
              <Field>
                <FieldLabel htmlFor="provisioned-email">Email</FieldLabel>
                <Input
                  id="provisioned-email"
                  value={credential.email}
                  readOnly
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="temporary-password">
                  Temporary password
                </FieldLabel>
                <Input
                  id="temporary-password"
                  value={credential.temporaryPassword}
                  readOnly
                  autoComplete="off"
                  spellCheck={false}
                />
                <FieldDescription>
                  Closing this dialog removes the password from this view.
                </FieldDescription>
              </Field>
              <Button onClick={() => setCredential(null)}>Done</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
function AccessDialog({
  entry,
  person,
  onClose,
  onSaved,
}: {
  entry?: Entry;
  person?: Person;
  onClose: () => void;
  onSaved: (credential?: Credential) => void;
}) {
  const [hours, setHours] = useState(entry ? "24" : "");
  const [limits, setLimits] = useState<Limits>(
    person?.limits ?? { orbChats: 2, orbMessages: 10, pages: 3 },
  );
  const [disabled, setDisabled] = useState(person?.disabled ?? false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const payload = {
        ...limits,
        ...(hours ? { hours: Number(hours) } : {}),
        ...(person ? { disabled } : {}),
      };
      if (entry)
        onSaved(
          await api<Credential>(
            `/admin/waitlist/${entry.id}/approve`,
            "POST",
            payload,
          ),
        );
      else if (person) {
        await api(`/admin/users/${person.id}/access`, "PATCH", payload);
        onSaved();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save access.");
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {entry ? "Approve early access" : "Manage guest access"}
          </DialogTitle>
          <DialogDescription>
            {entry
              ? `${entry.firstName} ${entry.lastName} · ${entry.email}`
              : `${person?.name} · ${person?.email}`}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <fieldset disabled={pending} className="space-y-4">
            <Field>
              <FieldLabel htmlFor="access-hours">
                {entry
                  ? "Access duration (hours)"
                  : "Extend access from now (hours)"}
              </FieldLabel>
              <Input
                id="access-hours"
                type="number"
                min="1"
                max="8760"
                step="1"
                required={!!entry}
                value={hours}
                onChange={(event) => setHours(event.target.value)}
                placeholder={entry ? undefined : "Keep current expiry"}
              />
              <FieldDescription>
                {entry
                  ? "Access begins when this request is approved."
                  : `Current expiry: ${date(person?.expiresAt ?? null)}. Leave empty to keep it.`}
              </FieldDescription>
            </Field>
            {(
              [
                ["orbChats", "Orb chats"],
                ["orbMessages", "Orb messages"],
                ["pages", "Pages created"],
              ] as const
            ).map(([key, label]) => (
              <Field key={key}>
                <FieldLabel htmlFor={`limit-${key}`}>{label}</FieldLabel>
                <Input
                  id={`limit-${key}`}
                  type="number"
                  min="0"
                  max={key === "orbMessages" ? 10000 : 1000}
                  step="1"
                  required
                  value={limits[key]}
                  onChange={(event) =>
                    setLimits((previous) => ({
                      ...previous,
                      [key]: Number(event.target.value),
                    }))
                  }
                />
              </Field>
            ))}
            <p className="type-caption text-muted-foreground">
              Limits are total allowances. Updating access does not reset usage.
            </p>
            {person && (
              <label className="type-body flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={disabled}
                  onChange={(event) => setDisabled(event.target.checked)}
                />
                Disable guest access
              </label>
            )}
            {error && (
              <p role="alert" className="type-body text-destructive">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <Button type="submit">
                {pending && <OrbitalLoader className="size-4" />}
                {entry ? "Accept and create account" : "Save access"}
              </Button>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
            </div>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}
