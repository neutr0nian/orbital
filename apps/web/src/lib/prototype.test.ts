import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { seedDemo, readDemo, storageKey } from "../features/prototype/model";
import { approveProposal } from "../features/prototype/proposals";

test("demo data is fictional, independent and stored under its own key", () => {
  const a = seedDemo(),
    b = seedDemo();
  a.pages[0].title = "Changed locally";
  assert.notEqual(a.pages[0].title, b.pages[0].title);
  assert.ok(a.people.every((person) => person.email.endsWith("@example.test")));
  assert.match(storageKey, /^orbital-design-prototype-/);
  assert.equal(
    new Set(a.tickets.map((ticket) => ticket.key)).size,
    a.tickets.length,
  );
  assert.ok(
    a.tickets.every((ticket) =>
      a.people.some((person) => person.id === ticket.assignee),
    ),
  );
});
test("demo reload restores local changes; corrupt or unavailable storage starts safely", () => {
  const data = seedDemo();
  data.pages[0].title = "Saved title";
  assert.equal(
    readDemo({ getItem: () => JSON.stringify(data) }).pages[0].title,
    "Saved title",
  );
  assert.equal(
    readDemo({ getItem: () => "{broken" }).pages[0].title,
    "Onboarding brief",
  );
  assert.equal(
    readDemo({
      getItem: () => {
        throw new Error("Blocked storage");
      },
    }).people[0].name,
    "Maya Chen",
  );
});
for (const kind of ["ticket", "event", "pr"] as const) {
  test(`Orb ${kind} approval is local, immutable and idempotent`, () => {
    const data = seedDemo();
    data.sessions[0].messages.push({
      id: "proposal",
      author: "orb",
      text: "Review",
      proposal: kind,
    });
    const before = JSON.stringify(data);
    const next = approveProposal(data, data.sessions[0].id, "proposal");
    assert.equal(JSON.stringify(data), before);
    assert.equal(next.sessions[0].messages.at(-1)?.approved, true);
    assert.equal(
      next.tickets.length,
      data.tickets.length + Number(kind === "ticket"),
    );
    assert.equal(
      next.events.length,
      data.events.length + Number(kind === "event"),
    );
    assert.equal(
      next.pullRequests.length,
      data.pullRequests.length + Number(kind === "pr"),
    );
    assert.equal(approveProposal(next, data.sessions[0].id, "proposal"), next);
    assert.equal(approveProposal(data, "unknown", "proposal"), data);
  });
}
test("prototype modules contain no backend transport or media connections", async () => {
  const directory = fileURLToPath(
    new URL("../features/prototype/", import.meta.url),
  );
  for (const file of await readdir(directory, { recursive: true })) {
    if (!/\.tsx?$/.test(file)) continue;
    const source = await readFile(`${directory}/${file}`, "utf8");
    assert.doesNotMatch(
      source,
      /\bfetch\s*\(|\bWebSocket\s*\(|getUserMedia|getDisplayMedia|authClient|jsonRequest|livekit-client|@\/features\/[^"']+\/api/,
      file,
    );
  }
});
