import assert from "node:assert/strict";
import { test } from "node:test";
import { seedDemo, readDemo } from "../features/prototype/model";
import { diffLines, diffStats } from "../features/prototype/engineering/diff";
import { parseRepository } from "../features/prototype/engineering/repository-config";
import {
  openPullRequest,
  approveReview,
  mergePullRequest,
  toggleReviewedFile,
} from "../features/prototype/engineering/actions";
import { scenarioFor } from "../features/prototype/engineering/orb-scenarios";

test("unified diff preserves before/after contents and line numbering", () => {
  const before = "first\nold value\nlast",
    after = "first\nnew value\nextra\nlast";
  const lines = diffLines(before, after);
  assert.equal(
    lines
      .filter((line) => line.kind !== "added")
      .map((line) => line.text)
      .join("\n"),
    before,
  );
  assert.equal(
    lines
      .filter((line) => line.kind !== "removed")
      .map((line) => line.text)
      .join("\n"),
    after,
  );
  assert.deepEqual(
    lines.filter((line) => line.oldLine).map((line) => line.oldLine),
    [1, 2, 3],
  );
  assert.deepEqual(
    lines.filter((line) => line.newLine).map((line) => line.newLine),
    [1, 2, 3, 4],
  );
  assert.deepEqual(diffStats([{ before, after }]), { added: 2, removed: 1 });
  assert.deepEqual(diffLines("", ""), []);
  assert.equal(diffLines("", "new")[0].kind, "added");
});

test("repository input validates provider, owner/name and secure URLs", () => {
  assert.equal(
    parseRepository("launch-crew/orbital-web", "github"),
    "launch-crew/orbital-web",
  );
  assert.equal(
    parseRepository("https://github.com/launch-crew/orbital-web.git", "github"),
    "launch-crew/orbital-web",
  );
  assert.equal(
    parseRepository("https://gitlab.com/crew/web/", "gitlab"),
    "crew/web",
  );
  for (const input of [
    "https://github.com.evil.test/crew/web",
    "http://github.com/crew/web",
    "https://user:secret@github.com/crew/web",
    "https://gitlab.com/crew/web",
    "crew",
    "../web",
    "https://github.com/crew/web?token=secret",
  ]) {
    assert.equal(parseRepository(input, "github"), null, input);
  }
});

test("PR creation is immutable, idempotent and blocked for disconnected/read-only repositories", () => {
  const data = seedDemo(),
    task = data.engineeringTasks[0],
    snapshot = JSON.stringify(data);
  const next = openPullRequest(data, task);
  assert.equal(JSON.stringify(data), snapshot);
  assert.equal(next.pullRequests.length, 1);
  assert.equal(openPullRequest(next, task), next);
  const readOnly = {
    ...data,
    repositories: data.repositories.map((repo) => ({
      ...repo,
      scope: "read" as const,
    })),
  };
  assert.equal(openPullRequest(readOnly, task), readOnly);
  const disconnected = { ...data, repositories: [] };
  assert.equal(openPullRequest(disconnected, task), disconnected);
});

test("review requires all files; unview invalidates approval; merge rechecks permissions and records completion", () => {
  const initial = seedDemo(),
    task = initial.engineeringTasks[0];
  let data = openPullRequest(initial, task);
  const prId = data.pullRequests[0].id;
  assert.equal(approveReview(data, prId), data);
  assert.equal(mergePullRequest(data, prId), data);
  for (const file of task.files)
    data = toggleReviewedFile(data, prId, file.path);
  data = approveReview(data, prId);
  assert.equal(data.pullRequests[0].status, "Approved");
  const unviewed = toggleReviewedFile(data, prId, task.files[0].path);
  assert.equal(unviewed.pullRequests[0].status, "Open");
  assert.equal(mergePullRequest(unviewed, prId), unviewed);
  const revoked = {
    ...data,
    repositories: data.repositories.map((repo) => ({
      ...repo,
      scope: "read" as const,
    })),
  };
  assert.equal(mergePullRequest(revoked, prId), revoked);
  const forged = {
    ...data,
    pullRequests: data.pullRequests.map((pr) => ({ ...pr, reviewedFiles: [] })),
  };
  assert.equal(mergePullRequest(forged, prId), forged);
  const merged = mergePullRequest(data, prId);
  assert.equal(merged.pullRequests[0].status, "Merged");
  assert.equal(merged.engineeringTasks[0].status, "completed");
  assert.equal(mergePullRequest(merged, prId), merged);
  assert.equal(toggleReviewedFile(merged, prId, task.files[0].path), merged);
});

test("existing prototype storage migrates without losing work and interrupted runs stop cleanly", () => {
  const data = seedDemo();
  data.pages[0].title = "My saved brief";
  data.pullRequests.push({
    id: "legacy",
    title: "Legacy PR",
    status: "Open",
    diff: "example",
  });
  data.sessions[0].messages.push({
    id: "interrupted",
    author: "orb",
    text: "",
    phase: "running",
  });
  const legacy = { ...data, engineeringTasks: undefined };
  const restored = readDemo({ getItem: () => JSON.stringify(legacy) });
  assert.equal(restored.pages[0].title, "My saved brief");
  assert.equal(restored.engineeringTasks.length, 1);
  assert.equal(restored.pullRequests[0].taskId, "onboarding-task");
  assert.equal(restored.sessions[0].messages.at(-1)?.phase, "stopped");
});

test("scripted Orb scenarios expose activity, sources and a reviewable result", () => {
  for (const prompt of [
    "Inspect the repository",
    "Create a ticket",
    "Schedule a review",
  ]) {
    const scenario = scenarioFor(prompt);
    assert.ok(scenario.steps.length > 1);
    assert.ok(scenario.sources.length > 1);
    assert.ok(scenario.proposal);
    assert.ok(scenario.steps.every((step) => step.tool && step.detail));
  }
  assert.equal(scenarioFor("hello").proposal, undefined);
});
