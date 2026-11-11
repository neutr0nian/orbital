import { LoadingSkeleton } from "@/components/loading";
import { Button } from "@/components/ui/button";
import { OptionPicker } from "@/components/ui/option-picker";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "./api";
type Policy = {
  teamId: string;
  revision: number;
  enabled: boolean;
  allowWrites: boolean;
  allowMessages: boolean;
  allowScheduling: boolean;
};
export function TeamOrbPolicy({
  teamId,
  admin,
}: {
  teamId: string;
  admin: boolean;
}) {
  const query = useQuery({
    queryKey: ["chat", "orb-policy", teamId],
    queryFn: () => api<Policy>(`/teams/${teamId}/orb-policy`),
  });
  if (query.isPending)
    return <LoadingSkeleton rows={2} label="Loading Orb policy" />;
  if (query.error)
    return (
      <p role="alert" className="type-caption text-destructive">
        {query.error.message}
      </p>
    );
  return (
    <PolicyForm key={query.data!.revision} policy={query.data!} admin={admin} />
  );
}
function PolicyForm({ policy, admin }: { policy: Policy; admin: boolean }) {
  const cache = useQueryClient(),
    [values, setValues] = useState(policy);
  const mutation = useMutation({
    mutationFn: () => {
      const { teamId, ...input } = values;
      return api<Policy>(`/teams/${teamId}/orb-policy`, "PATCH", input);
    },
    onSuccess: async () => {
      await cache.invalidateQueries({
        queryKey: ["chat", "orb-policy", policy.teamId],
      });
      await cache.invalidateQueries({ queryKey: ["assistant"] });
    },
  });
  return (
    <section className="space-y-3" aria-label="Orb access policy">
      <div>
        <h3 className="type-title">Orb access</h3>
        <p className="type-caption mt-1 text-muted-foreground">
          Orb acts on behalf of the requester. Their permissions and approval
          requirements always apply.
        </p>
      </div>
      {(
        [
          ["enabled", "Available in this Team"],
          ["allowWrites", "Propose changes"],
          ["allowMessages", "Send approved messages"],
          ["allowScheduling", "Schedule approved calls"],
        ] as const
      ).map(([key, label]) => (
        <div key={key} className="flex items-center justify-between gap-3">
          <span className="type-body">{label}</span>
          <OptionPicker
            label={label}
            value={String(values[key])}
            disabled={
              !admin ||
              mutation.isPending ||
              (key !== "enabled" && !values.enabled)
            }
            options={[
              { value: "true", label: "Allowed" },
              { value: "false", label: "Disabled" },
            ]}
            onChange={(value) =>
              setValues((v) => ({ ...v, [key]: value === "true" }))
            }
          />
        </div>
      ))}
      {mutation.error && (
        <p role="alert" className="type-caption text-destructive">
          {mutation.error.message}
        </p>
      )}
      {admin ? (
        <Button disabled={mutation.isPending} onClick={() => mutation.mutate()}>
          {mutation.isPending ? "Saving…" : "Save Orb policy"}
        </Button>
      ) : (
        <p className="type-caption text-muted-foreground">
          Only Team admins can change these settings.
        </p>
      )}
    </section>
  );
}
