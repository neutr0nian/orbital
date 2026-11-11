import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import * as Y from "yjs";
import type { AgentRun } from "@teamspace/shared";
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith("_test"))
  throw Error("Dedicated test database required");
if (!process.env.OPENAI_API_KEY) throw Error("Server API key missing");
process.env.DATABASE_URL = url;
const { db, pool } = await import("@teamspace/db");
const { createApp } = await import("../apps/api/src/app.js");
await migrate(db, {
  migrationsFolder: fileURLToPath(
    new URL("../packages/db/migrations", import.meta.url),
  ),
});
const app = await createApp();
const origin = process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173";
let uid: string | undefined,
  teamId: string | undefined,
  pageId: string | undefined;
try {
  const signed = await app.inject({
    method: "POST",
    url: "/api/auth/sign-up/email",
    headers: { origin },
    remoteAddress: "127.0.0.191",
    payload: {
      name: "OpenAI Smoke Test",
      email: `openai-smoke-${randomUUID()}@example.test`,
      password: `Test-${randomUUID()}`,
    },
  });
  if (signed.statusCode !== 200)
    throw Error("Unable to create isolated smoke-test account");
  uid = signed.json().user.id;
  const raw = signed.headers["set-cookie"];
  const cookie = (Array.isArray(raw) ? raw : [raw])
    .filter(Boolean)
    .map((v) => String(v).split(";")[0])
    .join("; ");
  teamId = (
    await pool.query(
      "INSERT INTO teams(name,created_by) VALUES('Isolated assistant smoke test',$1) RETURNING id",
      [uid],
    )
  ).rows[0].id;
  await pool.query(
    "INSERT INTO team_members(team_id,user_id,role) VALUES($1,$2,'admin')",
    [teamId, uid],
  );
  const sprintId = (
    await pool.query(
      "INSERT INTO sprints(team_id,name,start_date,duration_days,status) VALUES($1,'Smoke test sprint','2026-11-09',14,'active') RETURNING id",
      [teamId],
    )
  ).rows[0].id;
  const doc = new Y.Doc(),
    p = new Y.XmlElement("paragraph"),
    text = new Y.XmlText();
  text.insert(
    0,
    "Feature: unread chat badges. Show a numeric counter next to each chat with pending messages. Include thread replies, exclude the sender’s own messages, clear only messages actually read, preserve counts across reloads, and enforce chat membership. Acceptance: two unread messages show 2; viewing one leaves 1; reading the last removes the badge.",
  );
  p.insert(0, [text]);
  doc.getXmlFragment("default").insert(0, [p]);
  pageId = (
    await pool.query(
      "INSERT INTO pages(owner_id,title,state) VALUES($1,'Unread chat badges — public smoke fixture',$2) RETURNING id",
      [uid, Buffer.from(Y.encodeStateAsUpdate(doc))],
    )
  ).rows[0].id;
  doc.destroy();
  const call = (method: "GET" | "POST", url: string, payload?: unknown) =>
    app.inject({
      method,
      url,
      headers: { origin, cookie },
      ...(payload ? { payload } : {}),
    });
  const started = await call("POST", "/api/agent/runs", {
    requestId: randomUUID(),
    pageId,
    teamId,
    sprintId,
    count: 3,
    prompt:
      "Create exactly three focused implementation tickets from this feature brief. Include acceptance criteria and avoid invented requirements.",
    provider: "openai",
  });
  if (started.statusCode !== 202)
    throw Error("Unable to start the live model run");
  const id = started.json().id;
  let run: AgentRun | undefined;
  for (let i = 0; i < 100; i++) {
    const response = await call("GET", `/api/agent/runs/${id}`);
    run = response.json();
    if (run?.status !== "running") break;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  if (run?.status !== "awaiting_approval") {
    console.log(
      JSON.stringify({
        status: run?.status ?? "unknown",
        error: run?.error ?? "Run did not finish",
        model: run?.model,
      }),
    );
    process.exitCode = 1;
  } else {
    const approved = await call("POST", `/api/agent/runs/${id}/approve`, {
      revision: run.revision,
      tickets: run.draft,
    });
    if (approved.statusCode !== 200) throw Error("Live draft approval failed");
    const result = approved.json() as AgentRun;
    const repeated = await call("POST", `/api/agent/runs/${id}/approve`, {
      revision: run.revision,
      tickets: run.draft,
    });
    const count = (
      await pool.query(
        "SELECT count(*)::int AS count FROM sprint_tickets WHERE team_id=$1",
        [teamId],
      )
    ).rows[0].count;
    if (
      result.status !== "completed" ||
      result.result.length !== 3 ||
      repeated.statusCode !== 200 ||
      count !== 3
    )
      throw Error("Live end-to-end verification failed");
    console.log(
      JSON.stringify({
        status: "completed",
        provider: run.provider,
        model: run.model,
        tickets: count,
        usage: run.usage,
        duplicateApprovalSafe: true,
      }),
    );
  }
} finally {
  await app.close();
  if (teamId) await pool.query("DELETE FROM teams WHERE id=$1", [teamId]);
  if (pageId) await pool.query("DELETE FROM pages WHERE id=$1", [pageId]);
  if (uid) await pool.query('DELETE FROM "user" WHERE id=$1', [uid]);
  await pool.end();
}
