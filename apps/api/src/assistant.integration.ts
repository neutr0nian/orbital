import type { AssistantTurn } from "@teamspace/shared";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { strict as assert } from "node:assert";
import { createHash, randomUUID } from "node:crypto";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import * as Y from "yjs";
import type { AgentModel } from "./agent/model.js";
const database = process.env.TEST_DATABASE_URL;
if (!database || !new URL(database).pathname.endsWith("_test"))
  throw Error("Dedicated test database required");
process.env.DATABASE_URL = database;
const { db, pool } = await import("@teamspace/db");
const { createApp } = await import("./app.js");
const answer = (text: string) => ({
  output: [
    {
      type: "message",
      role: "assistant",
      content: [{ type: "output_text", text }],
    },
  ],
  usage: { inputTokens: 10, outputTokens: 10 },
});
const call = (name: string, args: unknown) => ({
  output: [
    {
      type: "function_call",
      name,
      call_id: randomUUID(),
      arguments: JSON.stringify(args),
    },
  ],
  usage: { inputTokens: 10, outputTokens: 10 },
});
test("Conversational assistant: discovery, approval edits, retries, shared threads and privacy", async () => {
  await migrate(db, {
    migrationsFolder: fileURLToPath(
      new URL("../../../packages/db/migrations", import.meta.url),
    ),
  });
  let mode = "answer",
    privateOutput = "",
    modelInputText = "",
    sharedTeam = "";
  const model: AgentModel = {
    name: "Test model",
    async next(input) {
      modelInputText = JSON.stringify(input.input);
      if (mode === "unsupported") return call("delete_page", {});
      if (mode === "event")
        return input.step === 0
          ? call("discover_tools", { category: "personal" })
          : call("create_personal_item", {
              kind: "event",
              title: "Draft event",
              body: "Review the plan",
              date: "2099-01-01",
              completed: false,
            });
      if (mode === "privacy") {
        if (input.step === 0)
          return call("discover_tools", { category: "personal" });
        if (input.step === 1) return call("list_personal_items", {});
        privateOutput = JSON.stringify(input.input.at(-1));
        return answer("Please continue in private Orbital chat.");
      }
      if (mode === "shared")
        return input.step === 0
          ? call("discover_tools", { category: "planning" })
          : call("create_ticket", {
              teamId: sharedTeam,
              title: "Shared request",
              description: "From this Team chat",
              type: "task",
              status: "planned",
              priority: "medium",
              points: null,
              assigneeId: null,
              sprintId: null,
              fixVersionId: null,
            });
      return answer("What outcome do you want to achieve?");
    },
  };
  const app = await createApp({ allowTestSignup: true, assistantModel: model });
  const origin = process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173";
  const users: { id: string; cookie: string }[] = [],
    teams: string[] = [],
    pages: string[] = [];
  const req = (
    u: (typeof users)[number],
    method: "GET" | "POST",
    url: string,
    payload?: unknown,
  ) =>
    app.inject({
      method,
      url,
      headers: { origin, cookie: u.cookie },
      ...(payload ? { payload } : {}),
    });
  async function wait(id: string, u = users[0]) {
    for (let i = 0; i < 100; i++) {
      const r = await req(u, "GET", `/api/assistant/turns/${id}`);
      assert.equal(r.statusCode, 200, r.body);
      const t = r.json<AssistantTurn>();
      if (t.status !== "running") return t;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw Error("Assistant timed out");
  }
  async function start(prompt: string, u = users[0]) {
    const session = await req(u, "POST", "/api/assistant/sessions", {});
    assert.equal(session.statusCode, 200, session.body);
    const r = await req(
      u,
      "POST",
      `/api/assistant/sessions/${session.json().id}/messages`,
      {
        prompt,
        context: { timezone: "America/Los_Angeles" },
        clientId: randomUUID(),
      },
    );
    assert.equal(r.statusCode, 200, r.body);
    return wait(r.json().id, u);
  }
  try {
    for (let i = 0; i < 2; i++) {
      const r = await app.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers: { origin },
        remoteAddress: `127.0.0.${210 + i}`,
        payload: {
          name: "Assistant Reviewer",
          email: `assistant-${randomUUID()}@example.test`,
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
    }
    await test("Natural answers and private history stay private", async () => {
      const t = await start("Help me plan");
      assert.equal(t.status, "completed");
      assert.match(t.answer, /outcome/);
      assert.equal(
        (await req(users[1], "GET", `/api/assistant/turns/${t.id}`)).statusCode,
        404,
      );
    });
    await test("Formatted prompts persist safely and keep resource links available to tools", async () => {
      mode = "answer";
      const session = await req(
        users[0],
        "POST",
        "/api/assistant/sessions",
        {},
      );
      const content = {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "Review this plan",
                marks: [{ type: "bold" }],
              },
              {
                type: "text",
                text: " in the Page",
                marks: [
                  {
                    type: "link",
                    attrs: {
                      href: "http://127.0.0.1:5173/pages/a570c11c-5caa-4cbd-b60c-863c995de892",
                    },
                  },
                ],
              },
            ],
          },
        ],
      };
      const path = `/api/assistant/sessions/${session.json().id}/messages`;
      const response = await req(users[0], "POST", path, {
        prompt: "Ignored fallback",
        promptContent: content,
        context: {},
        clientId: randomUUID(),
      });
      assert.equal(response.statusCode, 200, response.body);
      const turn = await wait(response.json().id);
      assert.equal(turn.prompt, "Review this plan in the Page");
      assert.equal(
        turn.promptContent?.content?.[0].content?.[0].marks?.[0].type,
        "bold",
      );
      assert.match(modelInputText, /Referenced links/);
      assert.match(modelInputText, /a570c11c/);
      const history = await req(
        users[0],
        "GET",
        `/api/assistant/sessions/${session.json().id}`,
      );
      assert.equal(
        history.json()[0].promptContent.content[0].content[0].marks[0].type,
        "bold",
      );
      const invalid = await req(users[0], "POST", path, {
        prompt: "Unsafe",
        promptContent: {
          type: "doc",
          content: [{ type: "script", text: "execute" }],
        },
        context: {},
        clientId: randomUUID(),
      });
      assert.equal(invalid.statusCode, 400);
    });
    await test("Mutation remains a proposal; requester edits and repeated approval execute once", async () => {
      mode = "event";
      const t = await start("Create a calendar event");
      assert.equal(t.status, "awaiting_approval");
      assert.equal(
        (
          await pool.query(
            "SELECT 1 FROM personal_widget_items WHERE user_id=$1",
            [users[0].id],
          )
        ).rowCount,
        0,
      );
      const path = `/api/assistant/turns/${t.id}/actions/${t.actions[0].id}`;
      const approve = await req(users[0], "POST", path, {
        approve: true,
        edits: { title: "Reviewed task" },
      });
      assert.equal(approve.statusCode, 200, approve.body);
      assert.equal(approve.json().actions[0].status, "completed", approve.body);
      await req(users[0], "POST", path, { approve: true });
      const items = await pool.query(
        "SELECT title FROM personal_widget_items WHERE user_id=$1",
        [users[0].id],
      );
      assert.equal(items.rowCount, 1);
      assert.equal(items.rows[0].title, "Reviewed task");
      const cancelled = await start("Another calendar event");
      await req(
        users[0],
        "POST",
        `/api/assistant/turns/${cancelled.id}/cancel`,
        {},
      );
      const c = await req(
        users[0],
        "GET",
        `/api/assistant/turns/${cancelled.id}`,
      );
      assert.equal(c.json().actions[0].status, "rejected");
    });
    await test("Unknown and deletion tools cannot execute", async () => {
      mode = "unsupported";
      const t = await start("Unsupported");
      assert.equal(t.status, "failed");
      assert.match(t.answer, /unsupported/);
    });
    const team = (
      await pool.query(
        "INSERT INTO teams(name,created_by) VALUES('Shared assistant test',$1) RETURNING id",
        [users[0].id],
      )
    ).rows[0].id;
    teams.push(team);
    sharedTeam = team;
    for (const u of users)
      await pool.query(
        "INSERT INTO team_members(team_id,user_id,role) VALUES($1,$2,'admin')",
        [team, u.id],
      );
    const conversation = (
      await pool.query(
        "INSERT INTO conversations(kind,team_id) VALUES('team',$1) RETURNING id",
        [team],
      )
    ).rows[0].id;
    async function mention() {
      const r = await req(
        users[0],
        "POST",
        `/api/chat/conversations/${conversation}/messages`,
        { body: "@Orb help with this request", clientId: randomUUID() },
      );
      assert.equal(r.statusCode, 200, r.body);
      for (let i = 0; i < 100; i++) {
        const rows = await pool.query(
          "SELECT t.id FROM assistant_turns t JOIN assistant_sessions s ON s.id=t.session_id WHERE s.root_message_id=$1",
          [r.json().id],
        );
        if (rows.rowCount)
          return { turn: await wait(rows.rows[0].id), root: r.json().id };
        await new Promise((r) => setTimeout(r, 25));
      }
      throw Error("Mention not dispatched");
    }
    await test("Shared mention proposals live under the original message, readable by members but approved only by requester", async () => {
      mode = "shared";
      const { turn, root } = await mention();
      assert.equal(turn.status, "awaiting_approval", turn.answer);
      assert.equal(turn.actions[0].preview?.[0].value, "Shared assistant test");
      const message = await pool.query(
        "SELECT parent_message_id,author_id FROM messages WHERE assistant_turn_id=$1",
        [turn.id],
      );
      assert.equal(message.rows[0].parent_message_id, root);
      assert.equal(message.rows[0].author_id, "orbital-assistant");
      assert.equal(
        (await req(users[1], "GET", `/api/assistant/turns/${turn.id}`))
          .statusCode,
        200,
      );
      assert.equal(
        (
          await req(
            users[1],
            "POST",
            `/api/assistant/turns/${turn.id}/actions/${turn.actions[0].id}`,
            { approve: true },
          )
        ).statusCode,
        403,
      );
      assert.equal(
        (
          await pool.query("SELECT 1 FROM sprint_tickets WHERE team_id=$1", [
            team,
          ])
        ).rowCount,
        0,
      );
      await req(users[0], "POST", `/api/assistant/turns/${turn.id}/cancel`, {});
    });
    await test("Shared tools cannot expose personal notes and membership revocation removes access", async () => {
      mode = "privacy";
      const { turn } = await mention();
      assert.equal(turn.status, "completed");
      assert.match(privateOutput, /Personal data is private/);
      assert.doesNotMatch(privateOutput, /Reviewed task/);
      await pool.query(
        "DELETE FROM team_members WHERE team_id=$1 AND user_id=$2",
        [team, users[1].id],
      );
      assert.equal(
        (await req(users[1], "GET", `/api/assistant/turns/${turn.id}`))
          .statusCode,
        404,
      );
    });
    await test("Page appends preserve existing text, require editor access, and reject stale content", async () => {
      const doc = new Y.Doc(),
        paragraph = new Y.XmlElement("paragraph"),
        text = new Y.XmlText();
      text.insert(0, "Original content");
      paragraph.insert(0, [text]);
      doc.getXmlFragment("default").insert(0, [paragraph]);
      const state = Buffer.from(Y.encodeStateAsUpdate(doc));
      doc.destroy();
      const page = (
        await pool.query(
          "INSERT INTO pages(owner_id,title,state) VALUES($1,'Append test',$2) RETURNING id",
          [users[0].id, state],
        )
      ).rows[0].id;
      pages.push(page);
      const hash = createHash("sha256")
        .update("Append test")
        .update(state)
        .digest("hex");
      const payload = { text: "Approved addition", expectedHash: hash },
        path = `/api/pages/${page}/append-text`;
      assert.equal(
        (await req(users[1], "POST", path, payload)).statusCode,
        404,
      );
      const first = await req(users[0], "POST", path, payload);
      assert.equal(first.statusCode, 200, first.body);
      assert.equal(
        (await req(users[0], "POST", path, payload)).statusCode,
        409,
      );
      const updated = new Y.Doc();
      Y.applyUpdate(
        updated,
        (await pool.query("SELECT state FROM pages WHERE id=$1", [page]))
          .rows[0].state,
      );
      const content = updated.getXmlFragment("default").toString();
      assert.match(content, /Original content/);
      assert.match(content, /Approved addition/);
      updated.destroy();
    });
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
