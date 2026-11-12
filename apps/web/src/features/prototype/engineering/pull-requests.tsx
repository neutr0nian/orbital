import { useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  GitBranch,
  GitMerge,
  GitPullRequest,
  MessageSquare,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { OrbAvatar } from "@/components/orb-icon";
import { ProfileAvatar } from "@/components/profile-avatar";
import { useDemo } from "../store";
import { id } from "../model";
import { useConfirmation } from "../confirmation";
import { WorkspaceTabs } from "./tabs";
import { CodeDiff } from "./code-diff";
import { PreviewChecks } from "./checks";
import { diffStats } from "./diff";
import { approveReview, mergePullRequest, toggleReviewedFile } from "./actions";
import "./engineering.css";

export default function PullRequests({
  selected,
  select,
  onTask,
}: {
  selected?: string;
  select: (id?: string) => void;
  onTask: (id: string) => void;
}) {
  const { data, setData } = useDemo();
  const [tab, setTab] = useState("overview");
  const [comment, setComment] = useState("");
  const { confirm, confirmation } = useConfirmation();
  const pr = data.pullRequests.find((item) => item.id === selected);
  const task =
    data.engineeringTasks.find((item) => item.id === pr?.taskId) ??
    data.engineeringTasks[0];
  if (!pr)
    return (
      <div className="engineering-pr-index">
        <header className="mb-7">
          <p className="type-caption mb-2 text-muted-foreground">
            Orb / Engineering
          </p>
          <h1 className="type-page-title">Pull requests</h1>
          <p className="mt-2 text-muted-foreground">
            Review the work, keep the decisions, ship with confidence.
          </p>
        </header>
        <div className="flex items-center gap-3 border-b pb-4">
          <GitPullRequest className="size-4" />
          <span>
            {
              data.pullRequests.filter((item) => item.status !== "Merged")
                .length
            }{" "}
            open
          </span>
          <span className="text-muted-foreground">
            {
              data.pullRequests.filter((item) => item.status === "Merged")
                .length
            }{" "}
            merged
          </span>
        </div>
        {data.pullRequests.map((item, index) => (
          <button
            key={item.id}
            className="engineering-pr-row"
            onClick={() => {
              setTab("overview");
              select(item.id);
            }}
          >
            <GitPullRequest className="mt-1 size-5 text-muted-foreground" />
            <span className="min-w-0 flex-1">
              <strong className="type-label block">{item.title}</strong>
              <span className="type-caption mt-2 block text-muted-foreground">
                #{index + 24} · Orb prepared this change · human review required
              </span>
            </span>
            <Badge variant="outline">{item.status}</Badge>
            <ChevronRight className="size-4" />
          </button>
        ))}
        {!data.pullRequests.length && (
          <div className="py-16 text-center">
            <GitPullRequest className="mx-auto mb-4 size-8 text-muted-foreground" />
            <h2 className="type-section-title">
              Good changes deserve a clear review.
            </h2>
            <p className="my-3 text-muted-foreground">
              Start with the prepared onboarding task. Inspect its diff, then
              create a demo PR.
            </p>
            <Button onClick={() => onTask(data.engineeringTasks[0].id)}>
              Open engineering task
              <ChevronRight />
            </Button>
          </div>
        )}
      </div>
    );
  const repository = data.repositories.find(
    (item) => item.id === pr.repositoryId,
  );
  const files = task?.files ?? [];
  const stats = diffStats(files);
  const reviewed = pr.reviewedFiles ?? [];
  const comments = pr.comments ?? [];
  const readOnly = pr.status === "Merged";
  const canApprove =
    pr.status === "Open" &&
    files.length > 0 &&
    files.every((file) => reviewed.includes(file.path));
  const canMerge =
    files.length > 0 &&
    files.every((file) => reviewed.includes(file.path)) &&
    pr.status === "Approved" &&
    !!repository &&
    repository.scope !== "read";
  const addComment = (body: string, file?: string, line?: number) =>
    setData((current) => ({
      ...current,
      pullRequests: current.pullRequests.map((item) =>
        item.id === pr.id
          ? {
              ...item,
              comments: [
                ...(item.comments ?? []),
                { id: id(), body, file, line },
              ],
            }
          : item,
      ),
    }));
  return (
    <section className="engineering-pr-detail">
      {confirmation}
      <header className="engineering-pr-header">
        <button
          className="type-caption mb-4 inline-flex items-center gap-1 text-muted-foreground"
          onClick={() => select()}
        >
          <ArrowLeft className="size-3" />
          Pull requests
        </button>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Badge variant="outline">
                <GitPullRequest className="mr-1 size-3" />
                {pr.status}
              </Badge>
              <span className="type-caption text-muted-foreground">
                #{data.pullRequests.findIndex((item) => item.id === pr.id) + 24}{" "}
                · Demo pull request
              </span>
            </div>
            <h1 className="type-page-title">{pr.title}</h1>
            <p className="type-caption mt-3 flex flex-wrap items-center gap-2 text-muted-foreground">
              <span>Orb proposes changes to</span>
              <code className="engineering-branch">
                {repository?.branch ?? "main"}
              </code>
              <span>from</span>
              <code className="engineering-branch">
                <GitBranch className="size-3" />
                {task?.branch ?? "orb/proposed-change"}
              </code>
            </p>
          </div>
          <Button variant="outline" onClick={() => task && onTask(task.id)}>
            View task
            <ChevronRight />
          </Button>
        </div>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b">
        <WorkspaceTabs
          label="Pull request"
          value={tab}
          onChange={setTab}
          items={[
            { id: "overview", label: "Overview" },
            { id: "files", label: "Files changed", count: files.length },
            { id: "checks", label: "Checks", count: 3 },
            { id: "discussion", label: "Discussion", count: comments.length },
          ]}
        />
        <span className="type-caption mr-5">
          <span className="diff-added-count">+{stats.added}</span>{" "}
          <span className="diff-removed-count">−{stats.removed}</span>
        </span>
      </div>
      <div className="engineering-pr-content" role="tabpanel" aria-label={tab}>
        {tab === "files" && (
          <CodeDiff
            files={files}
            comments={comments}
            reviewedFiles={reviewed}
            onComment={readOnly ? undefined : addComment}
            onReview={
              readOnly
                ? undefined
                : (file) =>
                    setData((current) =>
                      toggleReviewedFile(current, pr.id, file),
                    )
            }
          />
        )}
        {tab === "checks" && <PreviewChecks />}
        {tab === "overview" && (
          <div className="engineering-pr-overview">
            <article className="engineering-pr-description">
              <div className="mb-5 flex items-center gap-2">
                <OrbAvatar />
                <span className="type-label">Orb</span>
                <span className="type-caption text-muted-foreground">
                  prepared this change for your review
                </span>
              </div>
              <h2 className="type-section-title">
                Keep the next step within reach.
              </h2>
              <p className="my-4 leading-relaxed text-muted-foreground">
                {task?.summary}
              </p>
              <h3 className="type-label mb-3 mt-6">What changed</h3>
              <ul className="space-y-3">
                {[
                  "Save checklist progress when a teammate skips onboarding.",
                  "Show a Resume action on Home instead of hiding the checklist.",
                  "Add coverage for returning to skipped work.",
                ].map((text) => (
                  <li key={text} className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    {text}
                  </li>
                ))}
              </ul>
              <div className="engineering-review-checkpoint">
                <ShieldCheck className="size-5 shrink-0" />
                <div>
                  <h3 className="type-label">Your review is the checkpoint.</h3>
                  <p className="type-caption mt-1 leading-relaxed text-muted-foreground">
                    Inspect all {files.length} changed files and mark them as
                    viewed. Approval and merging are separate decisions.
                  </p>
                  <Button
                    variant="outline"
                    className="mt-3"
                    size="sm"
                    onClick={() => setTab("files")}
                  >
                    Review files
                    <ChevronRight />
                  </Button>
                </div>
              </div>
            </article>
            <aside className="engineering-pr-metadata">
              <h3 className="type-label mb-4">Details</h3>
              <dl>
                <dt>Repository</dt>
                <dd>{repository?.name ?? "Disconnected"}</dd>
                <dt>Linked work</dt>
                <dd>{task?.ticket ?? "ORB-2"} · Onboarding</dd>
                <dt>Reviewer</dt>
                <dd className="flex items-center gap-2">
                  <ProfileAvatar {...data.people[0]} size="sm" />
                  {data.people[0].name}
                </dd>
                <dt>Checks</dt>
                <dd className="flex items-center gap-1">
                  <Check className="size-3 text-emerald-600 dark:text-emerald-400" />
                  3 examples passed
                </dd>
                <dt>Files reviewed</dt>
                <dd>
                  {reviewed.length} of {files.length}
                </dd>
              </dl>
            </aside>
          </div>
        )}
        {tab === "discussion" && (
          <div className="engineering-discussion">
            {comments.length === 0 && (
              <div className="mb-6 flex items-start gap-3 text-muted-foreground">
                <MessageSquare className="size-5 shrink-0" />
                <p>
                  Keep review decisions with the work. Add a comment here, or
                  comment on a line in Files changed.
                </p>
              </div>
            )}
            {comments.map((item) => (
              <article key={item.id} className="mb-4 rounded-lg border p-4">
                <div className="mb-3 flex items-center gap-2">
                  <ProfileAvatar {...data.people[0]} size="sm" />
                  <strong className="type-label">{data.people[0].name}</strong>
                </div>
                {item.file && (
                  <p className="type-caption mb-2 text-muted-foreground">
                    {item.file}:{item.line}
                  </p>
                )}
                <p className="whitespace-pre-wrap">{item.body}</p>
              </article>
            ))}
            {!readOnly && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  if (comment.trim()) {
                    addComment(comment.trim());
                    setComment("");
                  }
                }}
              >
                <Textarea
                  aria-label="Pull request comment"
                  placeholder="Add context, ask a question, or leave feedback…"
                  rows={4}
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  required
                />
                <Button type="submit" className="mt-3">
                  Add comment
                </Button>
              </form>
            )}
          </div>
        )}
      </div>
      <footer className="engineering-review-footer">
        <div>
          <p className="type-label">
            {readOnly
              ? "Merged in the demo"
              : pr.status === "Approved"
                ? "Review approved"
                : "Human review required"}
          </p>
          <p className="type-caption mt-1 text-muted-foreground">
            {readOnly
              ? "No code was pushed to an external repository."
              : `${reviewed.length}/${files.length} files viewed · simulated checks`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {pr.status === "Changes requested" && (
            <Button
              variant="outline"
              onClick={() =>
                setData((current) => ({
                  ...current,
                  pullRequests: current.pullRequests.map((item) =>
                    item.id === pr.id ? { ...item, status: "Open" } : item,
                  ),
                }))
              }
            >
              Reopen review
            </Button>
          )}
          {!readOnly && pr.status !== "Changes requested" && (
            <Button
              variant="ghost"
              onClick={() => {
                setData((current) => ({
                  ...current,
                  pullRequests: current.pullRequests.map((item) =>
                    item.id === pr.id
                      ? { ...item, status: "Changes requested" }
                      : item,
                  ),
                }));
                setTab("discussion");
              }}
            >
              Request changes
            </Button>
          )}
          {pr.status !== "Approved" && !readOnly && (
            <Button
              disabled={!canApprove}
              onClick={() =>
                setData((current) => approveReview(current, pr.id))
              }
            >
              Approve review
            </Button>
          )}
          {pr.status === "Approved" && (
            <Button
              disabled={!canMerge}
              onClick={() =>
                confirm(
                  "Merge this demo pull request? This updates the prototype only. No external code is changed.",
                  () => setData((current) => mergePullRequest(current, pr.id)),
                )
              }
            >
              <GitMerge />
              Merge demo PR
            </Button>
          )}
        </div>
      </footer>
    </section>
  );
}
