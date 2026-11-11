import type { AgentRun } from "@teamspace/shared";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import * as Y from "yjs";
import { demoModel, type AgentModel } from "./agent/model.js";
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith("_test"))
  throw Error("Dedicated test database required");
process.env.DATABASE_URL = url;
const { db, pool } = await import("@teamspace/db");
const { createApp } = await import("./app.js");
const state = (text: string) => {
  const doc = new Y.Doc();
  const p = new Y.XmlElement("paragraph"),
    t = new Y.XmlText();
  t.insert(0, text);
  p.insert(0, [t]);
  doc.getXmlFragment("default").insert(0, [p]);
  const bytes = Buffer.from(Y.encodeStateAsUpdate(doc));
  doc.destroy();
  return bytes;
};
test("Assistant drafts require approval, enforce membership/source freshness, cancel safely and deduplicate concurrent approval", async () => {
  await migrate(db, {
    migrationsFolder: fileURLToPath(
      new URL("../../../packages/db/migrations", import.meta.url),
    ),
  });
  let adversarial = false,
    slow = false;
  const model: AgentModel = {
    name: "Test OpenAI adapter",
    async next(input) {
      if (adversarial)
        return {
          output: [
            {
              type: "function_call",
              name: "create_ticket",
              call_id: "bad",
              arguments: "{}",
            },
          ],
          usage: { inputTokens: 1, outputTokens: 1 },
        };
      if (slow)
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, 5000);
          input.signal.addEventListener(
            "abort",
            () => {
              clearTimeout(timer);
              reject(Error("aborted"));
            },
            { once: true },
          );
        });
      return demoModel.next(input);
    },
  };
  const app = await createApp({ allowTestSignup: true, agentModel: model }),
    origin = process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173";
  const users: { id: string; cookie: string }[] = [],
    teams: string[] = [],
    pages: string[] = [];
  const request = (
    u: (typeof users)[number] | null,
    method: "GET" | "POST",
    url: string,
    payload?: unknown,
    validOrigin = true,
  ) =>
    app.inject({
      method,
      url,
      headers: {
        origin: validOrigin ? origin : "https://other.test",
        ...(u ? { cookie: u.cookie } : {}),
      },
      ...(payload ? { payload } : {}),
    });
  try {
    for (let i = 0; i < 2; i++) {
      const r = await app.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers: { origin },
        remoteAddress: `127.0.0.${180 + i}`,
        payload: {
          name: "Assistant Test",
          email: `agent-${randomUUID()}@example.test`,
          password: `Test-${randomUUID()}`,
        },
      });
      assert.equal(r.statusCode, 200, r.body);
      const cookies = r.headers["set-cookie"];
      users.push({
        id: r.json().user.id,
        cookie: (Array.isArray(cookies) ? cookies : [cookies])
          .filter(Boolean)
          .map((v) => String(v).split(";")[0])
          .join("; "),
      });
      teams.push(
        (
          await pool.query(
            "INSERT INTO teams(name,created_by) VALUES('Agent test Team',$1) RETURNING id",
            [users[i].id],
          )
        ).rows[0].id,
      );
      await pool.query(
        "INSERT INTO team_members(team_id,user_id,role) VALUES($1,$2,'admin')",
        [teams[i], users[i].id],
      );
      pages.push(
        (
          await pool.query(
            "INSERT INTO pages(owner_id,title,state) VALUES($1,'Feature brief',$2) RETURNING id",
            [
              users[i].id,
              state(
                "Build a reminder widget. Users can add reminders, mark them done, and receive an in-app notification.",
              ),
            ],
          )
        ).rows[0].id,
      );
    }
    const sprint = (
      await pool.query(
        "INSERT INTO sprints(team_id,name,start_date,duration_days,status) VALUES($1,'Agent sprint','2026-11-08',14,'active') RETURNING id",
        [teams[0]],
      )
    ).rows[0].id;
    const payload = (overrides = {}) => ({
      requestId: randomUUID(),
      pageId: pages[0],
      teamId: teams[0],
      sprintId: sprint,
      prompt: "Create three tickets from this feature brief",
      count: 3,
      provider: "demo",
      ...overrides,
    });
    async function start(overrides = {}) {
      const r = await request(
        users[0],
        "POST",
        "/api/agent/runs",
        payload(overrides),
      );
      assert.equal(r.statusCode, 202, r.body);
      return r.json() as AgentRun;
    }
    async function wait(id: string) {
      for (let i = 0; i < 100; i++) {
        const r = await request(users[0], "GET", `/api/agent/runs/${id}`);
        assert.equal(r.statusCode, 200, r.body);
        const run = r.json() as AgentRun;
        if (run.status !== "running") return run;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      throw Error("Run timeout");
    }
    assert.equal(
      (await request(null, "GET", "/api/agent/options")).statusCode,
      401,
    );
    assert.equal(
      (await request(users[0], "POST", "/api/agent/runs", payload(), false))
        .statusCode,
      403,
    );
    const options = (
      await request(users[0], "GET", "/api/agent/options")
    ).json();
    assert.deepEqual(
      options.pages.map((p: { id: string }) => p.id),
      [pages[0]],
    );
    assert.deepEqual(
      options.teams.map((t: { id: string }) => t.id),
      [teams[0]],
    );
    assert.equal(
      (
        await request(
          users[0],
          "POST",
          "/api/agent/runs",
          payload({ pageId: pages[1] }),
        )
      ).statusCode,
      404,
    );
    assert.equal(
      (await request(users[1], "POST", "/api/agent/runs", payload()))
        .statusCode,
      404,
    );
    const first = await start(),
      draft = await wait(first.id);
    assert.equal(draft.status, "awaiting_approval");
    assert.equal(draft.draft.length, 3);
    assert.equal(draft.usage.requests, 3);
    assert.equal(draft.usage.inputTokens, 0);
    assert.equal(
      (
        await pool.query("SELECT 1 FROM sprint_tickets WHERE team_id=$1", [
          teams[0],
        ])
      ).rowCount,
      0,
    );
    assert.equal(
      (await request(users[1], "GET", `/api/agent/runs/${first.id}`))
        .statusCode,
      404,
    );
    assert.equal(
      (
        await request(users[0], "POST", `/api/agent/runs/${first.id}/approve`, {
          revision: 999,
          tickets: draft.draft,
        })
      ).statusCode,
      409,
    );
    const tickets = draft.draft.map((t, i) => ({
      ...t,
      title: `Reviewed ticket ${i + 1}`,
    }));
    const [a, b] = await Promise.all([
      request(users[0], "POST", `/api/agent/runs/${first.id}/approve`, {
        revision: draft.revision,
        tickets,
      }),
      request(users[0], "POST", `/api/agent/runs/${first.id}/approve`, {
        revision: draft.revision,
        tickets,
      }),
    ]);
    assert.equal(a.statusCode, 200, a.body);
    assert.equal(b.statusCode, 200, b.body);
    assert.deepEqual(a.json().result, b.json().result);
    assert.equal(
      (
        await pool.query(
          "SELECT 1 FROM sprint_tickets WHERE team_id=$1 AND sprint_id=$2 AND created_by=$3",
          [teams[0], sprint, users[0].id],
        )
      ).rowCount,
      3,
    );
    const changed = await wait((await start()).id);
    await pool.query("UPDATE pages SET state=$2 WHERE id=$1", [
      pages[0],
      state("Updated requirements"),
    ]);
    assert.equal(
      (
        await request(
          users[0],
          "POST",
          `/api/agent/runs/${changed.id}/approve`,
          { revision: changed.revision, tickets: changed.draft },
        )
      ).statusCode,
      409,
    );
    const cancelled = await wait((await start()).id);
    assert.equal(
      (
        await request(
          users[0],
          "POST",
          `/api/agent/runs/${cancelled.id}/cancel`,
          {},
        )
      ).statusCode,
      200,
    );
    assert.equal(
      (
        await request(
          users[0],
          "POST",
          `/api/agent/runs/${cancelled.id}/approve`,
          { revision: cancelled.revision, tickets: cancelled.draft },
        )
      ).statusCode,
      409,
    );
    adversarial = true;
    const malicious = await wait((await start({ provider: "openai" })).id);
    assert.equal(malicious.status, "failed");
    assert.match(malicious.error!, /unsupported/);
    adversarial = false;
    slow = true;
    const running = await start({ provider: "openai" });
    assert.equal(
      (
        await request(
          users[0],
          "POST",
          `/api/agent/runs/${running.id}/approve`,
          { revision: running.revision, tickets },
        )
      ).statusCode,
      409,
    );
    assert.equal(
      (
        await request(
          users[0],
          "POST",
          `/api/agent/runs/${running.id}/cancel`,
          {},
        )
      ).statusCode,
      200,
    );
    assert.equal((await wait(running.id)).status, "cancelled");
    slow = false;
    await pool.query(
      "INSERT INTO page_user_shares(page_id,user_id,role) VALUES($1,$2,'viewer')",
      [pages[1], users[0].id],
    );
    const shared = await wait((await start({ pageId: pages[1] })).id);
    await pool.query(
      "DELETE FROM page_user_shares WHERE page_id=$1 AND user_id=$2",
      [pages[1], users[0].id],
    );
    assert.equal(
      (
        await request(
          users[0],
          "POST",
          `/api/agent/runs/${shared.id}/approve`,
          { revision: shared.revision, tickets: shared.draft },
        )
      ).statusCode,
      404,
    );
    const revoked = await wait((await start()).id);
    await pool.query(
      "DELETE FROM team_members WHERE team_id=$1 AND user_id=$2",
      [teams[0], users[0].id],
    );
    assert.equal(
      (
        await request(
          users[0],
          "POST",
          `/api/agent/runs/${revoked.id}/approve`,
          { revision: revoked.revision, tickets: revoked.draft },
        )
      ).statusCode,
      404,
    );
    assert.equal(
      (await request(users[0], "GET", `/api/agent/runs/${revoked.id}`))
        .statusCode,
      404,
    );
    assert.equal(
      (
        await pool.query("SELECT 1 FROM sprint_tickets WHERE team_id=$1", [
          teams[0],
        ])
      ).rowCount,
      3,
    );
  } finally {
    await app.close();
    await pool.query("DELETE FROM teams WHERE id=ANY($1::uuid[])", [teams]);
    await pool.query("DELETE FROM pages WHERE id=ANY($1::uuid[])", [pages]);
    await pool.query('DELETE FROM "user" WHERE id=ANY($1::text[])', [
      users.map((u) => u.id),
    ]);
    await pool.end();
  }
});
