import { migrate } from "drizzle-orm/node-postgres/migrator";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { ModelItem } from "./agent/model.js";
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith("_test"))
  throw Error("Dedicated test database required");
process.env.DATABASE_URL = url;
const { db, pool } = await import("@teamspace/db");
const { createApp } = await import("./app.js");
const { modelImageParts } = await import("./content-images.js");
test("Rich tickets, idempotent comments and images respect current Team access and image scope", async () => {
  await migrate(db, {
    migrationsFolder: fileURLToPath(
      new URL("../../../packages/db/migrations", import.meta.url),
    ),
  });
  let modelInput: ModelItem[] = [];
  const app = await createApp({
      allowTestSignup: true,
      assistantModel: {
        name: "Image test adapter",
        async next(input) {
          modelInput = input.input;
          return {
            output: [
              {
                type: "message",
                role: "assistant",
                content: [{ type: "output_text", text: "Image received." }],
              },
            ],
            usage: { inputTokens: 1, outputTokens: 1 },
          };
        },
      },
    }),
    origin = process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173";
  const users: { id: string; cookie: string }[] = [],
    teams: string[] = [];
  const req = (
    i: number,
    method: "GET" | "POST" | "PATCH",
    path: string,
    payload?: object | string | Buffer,
    headers = {},
  ) =>
    app.inject({
      method,
      url: path,
      headers: { origin, cookie: users[i].cookie, ...headers },
      ...(payload !== undefined ? { payload } : {}),
    });
  try {
    for (let i = 0; i < 3; i++) {
      const r = await app.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        remoteAddress: `127.0.0.${215 + i}`,
        headers: { origin },
        payload: {
          name: "Content Test",
          email: `content-${randomUUID()}@example.test`,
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
    for (let i = 0; i < 2; i++) {
      const id = (
        await pool.query(
          "INSERT INTO teams(name,created_by) VALUES('Content test',$1) RETURNING id",
          [users[i].id],
        )
      ).rows[0].id;
      teams.push(id);
      await pool.query(
        "INSERT INTO team_members(team_id,user_id,role) VALUES($1,$2,'admin')",
        [id, users[i].id],
      );
    }
    await pool.query(
      "INSERT INTO team_members(team_id,user_id,role) VALUES($1,$2,'member')",
      [teams[0], users[1].id],
    );
    const base = `/api/sprints/teams/${teams[0]}/tickets`;
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Formatted description",
              marks: [{ type: "bold" }],
            },
          ],
        },
      ],
    };
    const created = await req(0, "POST", base, {
      title: "Rich ticket",
      descriptionContent: doc,
    });
    assert.equal(created.statusCode, 200, created.body);
    let ticket = created.json();
    assert.deepEqual(ticket.descriptionContent, doc);
    assert.equal(ticket.description, "Formatted description");
    assert.equal((await req(2, "GET", `${base}/${ticket.id}`)).statusCode, 404);
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5woAAAAASUVORK5CYII=",
      "base64",
    );
    const uploaded = await req(0, "POST", "/api/images", png, {
      "content-type": "image/png",
    });
    assert.equal(uploaded.statusCode, 200, uploaded.body);
    const src = uploaded.json().src;
    assert.equal((await req(1, "GET", src)).statusCode, 404);
    assert.equal(
      (
        await req(0, "POST", "/api/images", Buffer.from("not png"), {
          "content-type": "image/png",
        })
      ).statusCode,
      400,
    );
    assert.equal(
      (
        await req(0, "POST", "/api/images", png, {
          "content-type": "image/png",
          origin: "https://other.test",
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await req(2, "POST", `/api/images?ticketId=${ticket.id}`, png, {
          "content-type": "image/png",
        })
      ).statusCode,
      404,
    );
    const imageDoc = {
      type: "doc",
      content: [{ type: "image", attrs: { src, alt: "Test image" } }],
    };
    const comments = `${base}/${ticket.id}/comments`,
      clientId = randomUUID();
    const posted = await req(0, "POST", comments, {
      clientId,
      body: "",
      content: imageDoc,
    });
    assert.equal(posted.statusCode, 200, posted.body);
    assert.deepEqual(posted.json().content, imageDoc);
    assert.equal(
      (
        await req(0, "POST", comments, { clientId, body: "Different retry" })
      ).json().id,
      posted.json().id,
    );
    const image = await req(1, "GET", src);
    assert.equal(image.statusCode, 200);
    assert.equal(image.headers["cache-control"], "private, no-store");
    assert.deepEqual(image.rawPayload, png);
    assert.equal((await req(2, "GET", comments)).statusCode, 404);
    assert.equal((await req(1, "GET", comments)).json().items.length, 1);
    assert.equal(
      (
        await req(
          1,
          "GET",
          `/api/sprints/teams/${teams[1]}/tickets/${ticket.id}/comments`,
        )
      ).statusCode,
      404,
    );
    const other = await req(
      1,
      "POST",
      `/api/sprints/teams/${teams[1]}/tickets`,
      { title: "Other ticket", descriptionContent: imageDoc },
    );
    assert.equal(other.statusCode, 403, other.body);
    const vision = await modelImageParts(users[1].id, imageDoc as never);
    assert.equal(vision[0].type, "input_image");
    assert.equal(
      vision[0].image_url,
      `data:image/png;base64,${png.toString("base64")}`,
    );
    const session = await req(0, "POST", "/api/assistant/sessions", {});
    const turn = await req(
      0,
      "POST",
      `/api/assistant/sessions/${session.json().id}/messages`,
      {
        prompt: "Describe the attached image",
        promptContent: imageDoc,
        context: {},
        clientId: randomUUID(),
      },
    );
    assert.equal(turn.statusCode, 200, turn.body);
    let result = turn.json();
    for (let i = 0; i < 100 && result.status === "running"; i++) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      result = (
        await req(0, "GET", `/api/assistant/turns/${result.id}`)
      ).json();
    }
    assert.equal(result.status, "completed", JSON.stringify(result));
    const current = modelInput.filter((item) => item.role === "user").at(-1)!;
    assert.ok(Array.isArray(current.content));
    assert.ok(
      (current.content as { type: string }[]).some(
        (part) => part.type === "input_image",
      ),
    );
    const updated = await req(0, "PATCH", `${base}/${ticket.id}`, {
      revision: ticket.revision,
      description: "Plain edit",
    });
    assert.equal(updated.statusCode, 200, updated.body);
    assert.equal(updated.json().descriptionContent, null);
    await pool.query(
      "DELETE FROM team_members WHERE team_id=$1 AND user_id=$2",
      [teams[0], users[1].id],
    );
    assert.equal((await req(1, "GET", src)).statusCode, 404);
    assert.equal(
      (
        await req(1, "POST", comments, {
          clientId: randomUUID(),
          body: "No access",
        })
      ).statusCode,
      404,
    );
    await assert.rejects(() => modelImageParts(users[1].id, imageDoc as never));
  } finally {
    await pool.query("DELETE FROM teams WHERE id=ANY($1::uuid[])", [teams]);
    await pool.query('DELETE FROM "user" WHERE id=ANY($1::text[])', [
      users.map((u) => u.id),
    ]);
    await app.close();
    await pool.end();
  }
});
