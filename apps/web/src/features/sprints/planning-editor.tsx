import { sprintStatuses, versionStatuses } from "@teamspace/shared";
import { OrbitalLoader } from "@/components/loading";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { OptionPicker } from "@/components/ui/option-picker";
import { Textarea } from "@/components/ui/textarea";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { sprintApi } from "./api";
import { singular, type Editing } from "./view-config";

const planningFields = {
  sprints: {
    description:
      "Choose the sprint goal, dates, and duration in calendar days.",
    statuses: sprintStatuses,
    initialStatus: "planned",
  },
  versions: {
    description: "Name the version and set an optional release date.",
    statuses: versionStatuses,
    initialStatus: "unreleased",
  },
} as const;

/** Sprint/version metadata only. Ticket creation and rich editing use the ticket feature. */
export function PlanningEditor({
  editing,
  teamId,
  close,
}: {
  editing: Editing;
  teamId: string;
  close: () => void;
}) {
  if (editing.kind === "tickets") return null;
  return (
    <PlanningForm
      key={`${editing.kind}-${editing.item?.id ?? "new"}`}
      kind={editing.kind}
      item={editing.item}
      teamId={teamId}
      close={close}
    />
  );
}
function PlanningForm({
  kind,
  item,
  teamId,
  close,
}: {
  kind: keyof typeof planningFields;
  item?: Editing["item"];
  teamId: string;
  close: () => void;
}) {
  const config = planningFields[kind];
  const cache = useQueryClient();
  const [status, setStatus] = useState<string>(
    item?.status ?? config.initialStatus,
  );
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      sprintApi(
        `/teams/${teamId}/${kind}${item ? `/${item.id}` : ""}`,
        item ? "PATCH" : "POST",
        body,
      ),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ["sprints"] });
      close();
    },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const get = (name: string) => String(form.get(name) ?? "");
    const body: Record<string, unknown> = { name: get("name"), status };
    if (kind === "sprints")
      Object.assign(body, {
        goal: get("description"),
        startDate: get("startDate"),
        durationDays: Number(get("durationDays")),
      });
    else
      Object.assign(body, {
        description: get("description"),
        releaseDate: get("releaseDate") || null,
      });
    if (item) body.revision = item.revision;
    save.mutate(body);
  }
  const name = item && "name" in item ? item.name : "";
  const description =
    item && "goal" in item ? item.goal : (item?.description ?? "");
  const today = new Date();
  const localDay = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) close();
      }}
    >
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {item ? "Edit" : "New"} {singular[kind]}
          </DialogTitle>
          <DialogDescription>{config.description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit}>
          <fieldset className="space-y-4" disabled={save.isPending}>
            <label className="type-label flex flex-col gap-2">
              Name
              <Input
                name="name"
                defaultValue={name}
                required
                maxLength={200}
                autoFocus
              />
            </label>
            <label className="type-label flex flex-col gap-2">
              {kind === "sprints" ? "Goal" : "Description"}
              <Textarea
                name="description"
                defaultValue={description}
                maxLength={5000}
                rows={4}
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="type-label flex flex-col gap-2">
                Status
                <OptionPicker
                  label="Status"
                  value={status}
                  onChange={setStatus}
                  options={config.statuses.map((value) => ({
                    value,
                    label: value.charAt(0).toUpperCase() + value.slice(1),
                  }))}
                  disabled={save.isPending}
                />
              </label>
              {kind === "sprints" ? (
                <>
                  <label className="type-label flex flex-col gap-2">
                    Start date
                    <Input
                      name="startDate"
                      type="date"
                      required
                      defaultValue={
                        item && "startDate" in item ? item.startDate : localDay
                      }
                    />
                  </label>
                  <label className="type-label flex flex-col gap-2">
                    Duration (days)
                    <Input
                      name="durationDays"
                      type="number"
                      min={1}
                      max={90}
                      required
                      defaultValue={
                        item && "durationDays" in item ? item.durationDays : 14
                      }
                    />
                  </label>
                </>
              ) : (
                <label className="type-label flex flex-col gap-2">
                  Release date
                  <Input
                    name="releaseDate"
                    type="date"
                    defaultValue={
                      item && "releaseDate" in item
                        ? (item.releaseDate ?? "")
                        : ""
                    }
                  />
                </label>
              )}
            </div>
            {save.error && (
              <p role="alert" className="type-body text-destructive">
                {save.error.message}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={close}>
                Cancel
              </Button>
              <Button type="submit">
                {save.isPending && (
                  <OrbitalLoader className="size-4" label="Saving" />
                )}
                {save.isPending
                  ? "Saving…"
                  : item
                    ? "Save changes"
                    : `Create ${singular[kind]}`}
              </Button>
            </div>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}
