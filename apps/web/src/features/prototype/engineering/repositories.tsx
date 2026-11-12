import { useState } from "react";
import {
  Check,
  ChevronRight,
  FolderGit2,
  GitBranch,
  GitFork,
  LockKeyhole,
  Plus,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { OptionPicker } from "@/components/ui/option-picker";
import { useDemo } from "../store";
import { id, type Repository } from "../model";
import { useConfirmation } from "../confirmation";
import { parseRepository } from "./repository-config";
import "./engineering.css";

export default function RepositorySettings() {
  const { data, setData } = useDemo();
  const [connecting, setConnecting] = useState(false);
  const [editing, setEditing] = useState<Repository>();
  const { confirm, confirmation } = useConfirmation();
  const open = (repository?: Repository) => {
    setEditing(repository);
    setConnecting(true);
  };
  return (
    <div className="repository-settings">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="type-caption mb-2 text-muted-foreground">
            Workspace settings
          </p>
          <h1 className="type-page-title">Repositories</h1>
          <p className="mt-2 max-w-xl text-muted-foreground">
            Give Orb the code context it needs. You choose the repository, the
            Team and the permissions.
          </p>
        </div>
        <Button onClick={() => open()}>
          <Plus />
          Connect repository
        </Button>
      </header>
      <div className="repository-explainer">
        <span className="repository-explainer-icon">
          <FolderGit2 className="size-5" />
        </span>
        <div>
          <h2 className="type-label">Connect once. Keep the context close.</h2>
          <p className="type-caption mt-1 leading-relaxed text-muted-foreground">
            Orb can read project instructions, connect work to tickets, and
            prepare changes. Code reviews and pull requests live in the
            engineering workspace.
          </p>
        </div>
      </div>
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="type-section-title">Connected repositories</h2>
          <span className="type-caption text-muted-foreground">
            {data.repositories.length} connected
          </span>
        </div>
        {data.repositories.map((repository) => (
          <article key={repository.id} className="repository-connection">
            <div className="flex items-start gap-3">
              <FolderGit2 className="mt-1 size-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <h3 className="type-label break-all">{repository.name}</h3>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-muted-foreground">
                  <span className="type-caption inline-flex items-center gap-1">
                    <GitBranch className="size-3" />
                    {repository.branch}
                  </span>
                  <span className="type-caption">{repository.team}</span>
                  <span className="type-caption inline-flex items-center gap-1">
                    <ShieldCheck className="size-3" />
                    {repository.scope === "read"
                      ? "Read only"
                      : "Propose changes"}
                  </span>
                </div>
              </div>
              <Badge variant="outline">Demo connection</Badge>
            </div>
            <div className="repository-connection-footer">
              <span className="type-caption text-muted-foreground">
                {repository.context?.join(" · ") ||
                  "Code · Project instructions · Linked tickets"}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    confirm(
                      `Disconnect ${repository.name}? Existing demo tasks and reviews remain available.`,
                      () =>
                        setData((current) => ({
                          ...current,
                          repositories: current.repositories.filter(
                            (item) => item.id !== repository.id,
                          ),
                        })),
                    )
                  }
                >
                  Disconnect
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => open(repository)}
                >
                  Manage access
                </Button>
              </div>
            </div>
          </article>
        ))}
      </section>
      <p className="type-caption flex items-start gap-2 text-muted-foreground">
        <LockKeyhole className="size-3.5 shrink-0" />
        Prototype only. Connecting does not sign in to GitHub or GitLab, request
        credentials, or access a real repository.
      </p>
      {confirmation}
      <Dialog open={connecting} onOpenChange={setConnecting}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
          <ConnectionWizard
            key={editing?.id ?? String(connecting)}
            repository={editing}
            onClose={() => setConnecting(false)}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
function ConnectionWizard({
  repository,
  onClose,
}: {
  repository?: Repository;
  onClose: () => void;
}) {
  const { data, setData } = useDemo();
  const [step, setStep] = useState(repository ? 1 : 0);
  const [provider, setProvider] = useState<"github" | "gitlab">(
    repository?.provider ?? "github",
  );
  const [source, setSource] = useState(repository?.name ?? "");
  const [branch, setBranch] = useState(repository?.branch ?? "main");
  const [team, setTeam] = useState(
    repository?.team ??
      data.conversations.find((item) => item.team)?.name ??
      "Launch crew",
  );
  const [scope, setScope] = useState<"read" | "propose">(
    repository?.scope ?? "propose",
  );
  const [context, setContext] = useState(
    repository?.context ?? ["Code", "Project instructions", "Linked tickets"],
  );
  const [error, setError] = useState("");
  const name = parseRepository(source, provider);
  const save = () => {
    if (!name || !branch.trim()) return;
    if (
      data.repositories.some(
        (item) =>
          item.id !== repository?.id &&
          item.name.toLowerCase() === name.toLowerCase() &&
          (item.provider ?? "github") === provider,
      )
    ) {
      setError(
        "This repository is already connected. Use Manage access to update it.",
      );
      return;
    }
    const value: Repository = {
      id: repository?.id ?? id(),
      name,
      branch: branch.trim(),
      team,
      provider,
      scope,
      context,
    };
    setData((current) => ({
      ...current,
      repositories: [
        ...current.repositories.filter((item) => item.id !== value.id),
        value,
      ],
    }));
    onClose();
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {repository ? "Manage repository access" : "Connect a repository"}
        </DialogTitle>
        <DialogDescription>
          {
            [
              "Choose where your code lives.",
              "Define the context Orb can use.",
              "Review before connecting.",
            ][step]
          }
        </DialogDescription>
      </DialogHeader>
      <ol className="connection-stepper" aria-label="Connection progress">
        {["Source", "Access", "Review"].map((label, index) => (
          <li key={label} aria-current={step === index ? "step" : undefined}>
            <span>
              {step > index ? <Check className="size-3" /> : index + 1}
            </span>
            {label}
            {index < 2 && (
              <ChevronRight className="ml-auto size-3 text-muted-foreground" />
            )}
          </li>
        ))}
      </ol>
      {step === 0 && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            {(["github", "gitlab"] as const).map((value) => (
              <button
                key={value}
                className="repository-provider"
                aria-pressed={provider === value}
                onClick={() => setProvider(value)}
              >
                {value === "github" ? (
                  <FolderGit2 className="size-6" />
                ) : (
                  <GitFork className="size-6" />
                )}
                <strong>{value === "github" ? "GitHub" : "GitLab"}</strong>
                <span className="type-caption text-muted-foreground">
                  Demo connection
                </span>
              </button>
            ))}
          </div>
          <Field>
            <FieldLabel htmlFor="repository-source">
              Repository URL or owner/name
            </FieldLabel>
            <Input
              id="repository-source"
              value={source}
              placeholder={`https://${provider}.com/your-team/your-project`}
              onChange={(event) => {
                setSource(event.target.value);
                setError("");
              }}
            />
            <p className="type-caption text-muted-foreground">
              For example: launch-crew/orbital-web
            </p>
          </Field>
        </div>
      )}
      {step === 1 && (
        <div className="space-y-5">
          <div className="flex items-center gap-3 rounded-lg border p-3">
            <FolderGit2 className="size-5" />
            <span className="type-label break-all">{name}</span>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field>
              <FieldLabel htmlFor="repository-branch">
                Default branch
              </FieldLabel>
              <Input
                id="repository-branch"
                value={branch}
                onChange={(event) => setBranch(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel>Team</FieldLabel>
              <OptionPicker
                value={team}
                onChange={setTeam}
                label="Repository Team"
                options={data.conversations
                  .filter((item) => item.team)
                  .map((item) => ({ label: item.name, value: item.name }))}
              />
            </Field>
          </div>
          <fieldset className="space-y-3">
            <legend className="type-label mb-2">What can Orb do?</legend>
            <RadioGroup
              name="orb-scope"
              value={scope}
              onValueChange={(value) => {
                if (value === "read" || value === "propose") setScope(value);
              }}
              className="space-y-3"
            >
              {[
                {
                  value: "read",
                  title: "Read and understand",
                  description: "Explore code and answer questions.",
                },
                {
                  value: "propose",
                  title: "Read and propose changes",
                  description: "Prepare diffs and draft PRs for human review.",
                },
              ].map((option) => (
                <label
                  key={option.value}
                  className="flex cursor-pointer items-start gap-3 rounded-lg border p-3"
                >
                  <RadioGroupItem value={option.value} className="mt-1" />
                  <span>
                    <span className="type-label block">{option.title}</span>
                    <span className="type-caption text-muted-foreground">
                      {option.description}
                    </span>
                  </span>
                </label>
              ))}
            </RadioGroup>
          </fieldset>
          <fieldset>
            <legend className="type-label mb-3">Include as context</legend>
            <div className="flex flex-wrap gap-4">
              {["Code", "Project instructions", "Linked tickets"].map(
                (item) => (
                  <label
                    key={item}
                    className="type-caption flex items-center gap-2"
                  >
                    <Checkbox
                      checked={context.includes(item)}
                      onCheckedChange={(checked) =>
                        setContext(
                          checked
                            ? [...context, item]
                            : context.filter((value) => value !== item),
                        )
                      }
                    />
                    {item}
                  </label>
                ),
              )}
            </div>
          </fieldset>
        </div>
      )}
      {step === 2 && (
        <div className="space-y-4">
          <div className="rounded-lg border p-4">
            <div className="flex items-center gap-2">
              <FolderGit2 className="size-5" />
              <h3 className="type-label break-all">{name}</h3>
            </div>
            <dl className="mt-4 grid grid-cols-[7rem_1fr] gap-3 text-sm">
              <dt className="text-muted-foreground">Team</dt>
              <dd>{team}</dd>
              <dt className="text-muted-foreground">Branch</dt>
              <dd>{branch}</dd>
              <dt className="text-muted-foreground">Orb access</dt>
              <dd>
                {scope === "read" ? "Read only" : "Read and propose changes"}
              </dd>
              <dt className="text-muted-foreground">Context</dt>
              <dd>{context.join(", ") || "None selected"}</dd>
            </dl>
          </div>
          <p className="type-caption flex items-start gap-2 leading-relaxed text-muted-foreground">
            <ShieldCheck className="size-4 shrink-0" />
            Orb cannot merge, publish or change repository permissions. Proposed
            changes require your review.
          </p>
          <p className="type-caption flex items-center gap-2 text-muted-foreground">
            <Sparkles className="size-3.5" />
            No external authorization in this prototype.
          </p>
        </div>
      )}
      {error && (
        <p role="alert" className="type-caption text-destructive">
          {error}
        </p>
      )}
      <div className="mt-2 flex justify-between border-t pt-4">
        <Button
          variant="ghost"
          onClick={() => (step === 0 ? onClose() : setStep(step - 1))}
        >
          {step === 0 ? "Cancel" : "Back"}
        </Button>
        <Button
          onClick={() => {
            if (!name) {
              setError(
                `Enter a valid ${provider === "github" ? "GitHub" : "GitLab"} repository URL or owner/name.`,
              );
              return;
            }
            if (!branch.trim()) {
              setError("Enter a default branch.");
              return;
            }
            if (step === 2) save();
            else setStep(step + 1);
          }}
        >
          {step === 2 ? "Connect demo repository" : "Continue"}
          {step < 2 && <ChevronRight />}
        </Button>
      </div>
    </>
  );
}
