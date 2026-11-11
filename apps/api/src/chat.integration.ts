import { migrate } from "drizzle-orm/node-postgres/migrator";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || !new URL(testUrl).pathname.endsWith("_test"))
  throw new Error("A dedicated TEST_DATABASE_URL ending in _test is required.");
process.env.DATABASE_URL = testUrl;
const { db, pool } = await import("@teamspace/db");
const { createApp } = await import("./app.js");
test("chat privacy, Team CRUD, membership policies, concurrency, and message retries", async () => {
  await migrate(db, {
    migrationsFolder: fileURLToPath(
      new URL("../../../packages/db/migrations", import.meta.url),
    ),
  });
  const app = await createApp({ allowTestSignup: true });
  const origin = process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173";
  const people: {
    id: string;
    email: string;
    cookie: string;
    password: string;
  }[] = [];
  const conversations: string[] = [];
  try {
    for (const name of ["Alice", "Bob", "Carol"]) {
      const email = `chat-${randomUUID()}@example.test`;
      const password = `Test-${randomUUID()}`;
      const result = await app.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers: { origin },
        payload: {
          name,
          email,
          password,
          ...(name === "Alice" ? { image: "/avatars/star.svg" } : {}),
        },
      });
      assert.equal(result.statusCode, 200, result.body);
      assert.match(result.json().user.image, /^\/avatars\/[a-z]+\.svg$/);
      if (name === "Alice")
        assert.equal(result.json().user.image, "/avatars/star.svg");
      const cookie = (
        Array.isArray(result.headers["set-cookie"])
          ? result.headers["set-cookie"]
          : [result.headers["set-cookie"]]
      )
        .filter(Boolean)
        .map((v) => String(v).split(";")[0])
        .join("; ");
      people.push({ id: result.json().user.id, email, cookie, password });
    }
    const [alice, bob, carol] = people;
    const unauthenticatedSearch = await app.inject({
      method: "GET",
      url: "/api/chat/users?q=chat",
    });
    assert.equal(unauthenticatedSearch.statusCode, 401);
    const search = await app.inject({
      method: "GET",
      url: `/api/chat/users?q=${encodeURIComponent(bob.email.slice(0, 20).toUpperCase())}`,
      headers: { cookie: alice.cookie },
    });
    assert.equal(search.statusCode, 200);
    assert.equal(search.json()[0].email, bob.email);
    assert.deepEqual(Object.keys(search.json()[0]).sort(), [
      "email",
      "id",
      "image",
      "name",
    ]);
    const byName = await app.inject({
      method: "GET",
      url: "/api/chat/users?q=bOb",
      headers: { cookie: alice.cookie },
    });
    assert.equal(byName.statusCode, 200);
    assert.ok(
      byName.json().some((person: { id: string }) => person.id === bob.id),
    );
    const self = await app.inject({
      method: "GET",
      url: `/api/chat/users?q=${encodeURIComponent(alice.email)}`,
      headers: { cookie: alice.cookie },
    });
    assert.deepEqual(self.json(), []);
    const wildcard = await app.inject({
      method: "GET",
      url: "/api/chat/users?q=%25",
      headers: { cookie: alice.cookie },
    });
    assert.deepEqual(wildcard.json(), []);
    const empty = await app.inject({
      method: "GET",
      url: "/api/chat/users",
      headers: { cookie: alice.cookie },
    });
    assert.deepEqual(empty.json(), []);

    async function call(
      person: typeof alice | undefined,
      method: "GET" | "POST" | "PATCH" | "DELETE",
      path: string,
      payload?: unknown,
    ) {
      return app.inject({
        method,
        url: `/api/chat${path}`,
        headers: { origin, ...(person ? { cookie: person.cookie } : {}) },
        ...(payload ? { payload } : {}),
      });
    }
    assert.equal(
      (await call(undefined, "GET", "/conversations")).statusCode,
      401,
    );
    const created = await call(alice, "POST", "/teams", {
      name: "Engineering",
      description: "Feature work",
    });
    assert.equal(created.statusCode, 200, created.body);
    const { id, teamId } = created.json();
    conversations.push(id);
    assert.equal(
      (await call(alice, "GET", `/teams/${teamId}`)).json().role,
      "admin",
    );
    assert.equal(
      (await call(carol, "GET", `/teams/${teamId}`)).statusCode,
      404,
    );
    assert.equal(
      (
        await call(alice, "PATCH", `/teams/${teamId}`, {
          name: "Product engineering",
          description: "Updated",
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (await call(alice, "DELETE", `/teams/${teamId}/members/${alice.id}`))
        .statusCode,
      409,
    );
    assert.equal(
      (
        await call(alice, "PATCH", `/teams/${teamId}/members/${alice.id}`, {
          role: "member",
        })
      ).statusCode,
      409,
    );
    assert.equal(
      (
        await call(alice, "POST", `/teams/${teamId}/members`, {
          email: bob.email,
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (
        await call(alice, "POST", `/teams/${teamId}/members`, {
          email: bob.email,
        })
      ).statusCode,
      409,
    );
    assert.equal(
      (
        await call(bob, "POST", `/teams/${teamId}/members`, {
          email: carol.email,
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (await call(bob, "PATCH", `/teams/${teamId}`, { name: "Unauthorized" }))
        .statusCode,
      403,
    );
    assert.equal(
      (await call(bob, "DELETE", `/teams/${teamId}`)).statusCode,
      403,
    );
    assert.equal(
      (
        await call(bob, "PATCH", `/teams/${teamId}/members/${bob.id}`, {
          role: "admin",
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (await call(carol, "GET", `/conversations/${id}/messages`)).statusCode,
      404,
    );
    assert.equal(
      (
        await call(carol, "POST", `/conversations/${id}/messages`, {
          body: "Blocked",
          clientId: randomUUID(),
        })
      ).statusCode,
      404,
    );
    const clientId = randomUUID();
    const message = await call(bob, "POST", `/conversations/${id}/messages`, {
      body: "Hello team",
      clientId,
    });
    assert.equal(message.statusCode, 200, message.body);
    const retried = await call(bob, "POST", `/conversations/${id}/messages`, {
      body: "Hello team",
      clientId,
    });
    assert.equal(retried.json().id, message.json().id);
    assert.equal(
      (
        await call(bob, "POST", `/conversations/${id}/messages`, {
          body: "Changed retry",
          clientId,
        })
      ).statusCode,
      409,
    );
    const history = await call(alice, "GET", `/conversations/${id}/messages`);
    assert.equal(history.json().messages.length, 1);
    assert.equal(history.json().messages[0].authorId, bob.id);
    const rootId = message.json().id;
    assert.equal(
      (
        await call(
          alice,
          "POST",
          `/conversations/${id}/messages/${rootId}/pin`,
          {},
        )
      ).statusCode,
      200,
    );
    assert.equal(
      (
        await call(
          alice,
          "POST",
          `/conversations/${id}/messages/${rootId}/pin`,
          {},
        )
      ).statusCode,
      200,
    );
    assert.equal(
      (await call(bob, "GET", `/conversations/${id}/messages/${rootId}`)).json()
        .pinned,
      true,
    );
    assert.equal(
      (
        await call(alice, "GET", `/conversations/${id}/messages/${rootId}`)
      ).json().pinned,
      true,
    );
    assert.equal(
      (await call(alice, "GET", `/conversations/${id}/find?pinned=1`)).json()
        .messages.length,
      1,
    );
    assert.equal(
      (await call(bob, "GET", `/conversations/${id}/find?pinned=1`)).json()
        .messages.length,
      1,
    );
    assert.equal(
      (await call(carol, "GET", `/conversations/${id}/find?q=Hello`))
        .statusCode,
      404,
    );
    assert.equal(
      (
        await call(
          carol,
          "POST",
          `/conversations/${id}/messages/${rootId}/pin`,
          {},
        )
      ).statusCode,
      404,
    );
    await call(bob, "DELETE", `/conversations/${id}/messages/${rootId}/pin`);
    assert.equal(
      (
        await call(alice, "GET", `/conversations/${id}/find?q=Hello&pinned=1`)
      ).json().messages.length,
      0,
    );
    assert.equal(
      (await call(alice, "GET", `/conversations/${id}/find?q=%25`)).json()
        .messages.length,
      0,
    );
    assert.equal(
      (
        await call(
          alice,
          "GET",
          `/conversations/${id}/find?before=${randomUUID()}`,
        )
      ).statusCode,
      400,
    );
    await call(alice, "DELETE", `/conversations/${id}/messages/${rootId}/pin`);
    assert.equal(
      (await call(alice, "GET", `/conversations/${id}/find?pinned=1`)).json()
        .messages.length,
      0,
    );

    const replyInput = {
      body: "A threaded reply",
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "A threaded reply",
                marks: [{ type: "bold" }],
              },
            ],
          },
        ],
      },
      clientId: randomUUID(),
      parentMessageId: rootId,
    };
    const threaded = await call(
      alice,
      "POST",
      `/conversations/${id}/messages`,
      replyInput,
    );
    assert.equal(threaded.statusCode, 200, threaded.body);
    assert.equal(
      (
        await call(alice, "POST", `/conversations/${id}/messages`, replyInput)
      ).json().id,
      threaded.json().id,
    );
    assert.equal(
      (
        await call(alice, "POST", `/conversations/${id}/messages`, {
          ...replyInput,
          parentMessageId: null,
        })
      ).statusCode,
      409,
    );
    const roots = (
      await call(bob, "GET", `/conversations/${id}/messages`)
    ).json();
    assert.equal(roots.messages.length, 1);
    assert.equal(roots.messages[0].replyCount, 1);
    const threadPath = `/conversations/${id}/messages?thread=${rootId}`;
    const replies = (await call(bob, "GET", threadPath)).json();
    assert.equal(replies.messages.length, 1);
    assert.equal(replies.messages[0].parentMessageId, rootId);
    const timeline = await call(
      bob,
      "GET",
      `/conversations/${id}/messages?timeline=1`,
    );
    assert.equal(timeline.statusCode, 200, timeline.body);
    assert.equal(timeline.json().messages.length, 2);
    assert.ok(
      timeline
        .json()
        .messages.some(
          (item: { id: string }) => item.id === threaded.json().id,
        ),
    );
    const earlier = await call(
      bob,
      "GET",
      `/conversations/${id}/messages?timeline=1&before=${threaded.json().id}`,
    );
    assert.equal(earlier.statusCode, 200, earlier.body);
    assert.ok(
      !earlier
        .json()
        .messages.some(
          (item: { id: string }) => item.id === threaded.json().id,
        ),
    );

    assert.deepEqual(replies.messages[0].content, replyInput.content);
    assert.equal(replies.messages[0].body, "A threaded reply");
    assert.equal(
      (
        await call(alice, "POST", `/conversations/${id}/messages`, {
          ...replyInput,
          clientId: randomUUID(),
          content: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [
                  {
                    type: "text",
                    text: "Bad link",
                    marks: [
                      { type: "link", attrs: { href: "javascript:alert(1)" } },
                    ],
                  },
                ],
              },
            ],
          },
        })
      ).statusCode,
      400,
    );
    assert.equal(
      (
        await call(alice, "POST", `/conversations/${id}/messages`, {
          ...replyInput,
          content: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [
                  {
                    type: "text",
                    text: "A threaded reply",
                    marks: [{ type: "italic" }],
                  },
                ],
              },
            ],
          },
        })
      ).statusCode,
      409,
    );

    assert.equal((await call(carol, "GET", threadPath)).statusCode, 404);
    assert.equal(
      (
        await call(carol, "POST", `/conversations/${id}/messages`, {
          ...replyInput,
          clientId: randomUUID(),
        })
      ).statusCode,
      404,
    );
    assert.equal(
      (
        await call(alice, "POST", `/conversations/${id}/messages`, {
          ...replyInput,
          clientId: randomUUID(),
          parentMessageId: threaded.json().id,
        })
      ).statusCode,
      404,
    );
    assert.equal(
      (await call(alice, "GET", `${threadPath}&before=${rootId}`)).statusCode,
      400,
    );
    assert.equal(
      (
        await call(
          alice,
          "GET",
          `/conversations/${id}/messages?thread=${randomUUID()}`,
        )
      ).statusCode,
      404,
    );

    assert.equal(
      (
        await call(alice, "PATCH", `/teams/${teamId}/members/${bob.id}`, {
          role: "admin",
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (
        await call(bob, "POST", `/teams/${teamId}/members`, {
          email: carol.email,
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (await call(alice, "DELETE", `/teams/${teamId}/members/${carol.id}`))
        .statusCode,
      200,
    );
    assert.equal(
      (await call(carol, "GET", `/conversations/${id}/messages`)).statusCode,
      404,
    );
    assert.equal(
      (
        await call(carol, "POST", `/conversations/${id}/messages`, {
          body: "After removal",
          clientId: randomUUID(),
        })
      ).statusCode,
      404,
    );
    assert.equal(
      (await call(carol, "GET", "/conversations"))
        .json()
        .some((c: { id: string }) => c.id === id),
      false,
    );
    const direct = await call(alice, "POST", "/direct", { email: bob.email });
    assert.equal(direct.statusCode, 200, direct.body);
    const directId = direct.json().id;
    conversations.push(directId);
    assert.equal(
      (
        await call(
          alice,
          "POST",
          `/conversations/${directId}/messages/${rootId}/pin`,
          {},
        )
      ).statusCode,
      404,
    );
    assert.equal(
      (
        await call(
          alice,
          "GET",
          `/conversations/${directId}/messages/${rootId}`,
        )
      ).statusCode,
      404,
    );
    const online = randomUUID(),
      away = randomUUID();
    async function bobPresence() {
      return (await call(alice, "GET", "/conversations"))
        .json()
        .find((entry: { id: string }) => entry.id === directId);
    }
    assert.equal(
      (
        await call(bob, "POST", "/presence", {
          connectionId: online,
          state: "online",
        })
      ).statusCode,
      200,
    );
    assert.equal((await bobPresence()).presence, "online");
    await call(bob, "POST", "/presence", { connectionId: away, state: "away" });
    assert.equal(
      (await bobPresence()).presence,
      "online",
      "an away tab must not override an online one",
    );
    await call(carol, "DELETE", `/presence/${online}`);
    assert.equal((await bobPresence()).presence, "online");
    await call(bob, "DELETE", `/presence/${online}`);
    assert.equal((await bobPresence()).presence, "away");
    assert.ok((await bobPresence()).lastSeenAt);
    await pool.query(
      "UPDATE presence_connections SET heartbeat_at=now()-interval '80 seconds' WHERE id=$1",
      [away],
    );
    assert.equal((await bobPresence()).presence, "offline");

    assert.equal(
      (
        await call(alice, "POST", `/conversations/${directId}/messages`, {
          body: "Wrong conversation",
          clientId: randomUUID(),
          parentMessageId: rootId,
        })
      ).statusCode,
      404,
    );
    assert.equal(
      (
        await call(
          alice,
          "GET",
          `/conversations/${directId}/messages?thread=${rootId}`,
        )
      ).statusCode,
      404,
    );

    const reverse = await call(bob, "POST", "/direct", { email: alice.email });
    assert.equal(reverse.json().id, directId);
    const parallel = await Promise.all([
      call(alice, "POST", "/direct", { email: bob.email }),
      call(bob, "POST", "/direct", { email: alice.email }),
    ]);
    assert.ok(parallel.every((r) => r.json().id === directId));
    assert.equal(
      (await call(alice, "POST", "/direct", { email: alice.email })).statusCode,
      400,
    );
    assert.equal(
      (await call(carol, "GET", `/conversations/${directId}/messages`))
        .statusCode,
      404,
    );
    assert.equal(
      (await call(alice, "GET", "/conversations")).json()[0].id,
      directId,
    );
    await call(alice, "POST", `/conversations/${id}/messages`, {
      body: "Recent Team activity",
      clientId: randomUUID(),
    });
    assert.equal((await call(alice, "GET", "/conversations")).json()[0].id, id);
    // More than one page, with sub-millisecond timestamps, exercises lossless cursors.
    await pool.query(
      `INSERT INTO messages (conversation_id,author_id,client_id,body,created_at)
   SELECT $1,$2,gen_random_uuid(), 'Message '||n, '2026-01-01 00:00:00+00'::timestamptz+n*interval '1 microsecond' FROM generate_series(1,55) n`,
      [directId, alice.id],
    );
    const page1 = (
      await call(bob, "GET", `/conversations/${directId}/messages`)
    ).json();
    assert.equal(page1.messages.length, 50);
    assert.equal(page1.hasMore, true);
    const page2 = (
      await call(
        bob,
        "GET",
        `/conversations/${directId}/messages?before=${page1.messages[0].id}`,
      )
    ).json();
    assert.equal(page2.messages.length, 5);
    assert.equal(page2.hasMore, false);
    assert.equal(
      new Set([...page1.messages, ...page2.messages].map((m) => m.id)).size,
      55,
    );
    const revokedSocket = await app.injectWS("/api/chat/events", {
      headers: { origin, cookie: bob.cookie },
    });
    let notified = false;
    revokedSocket.on("message", (raw) => {
      if (JSON.parse(String(raw)).type === "chat:changed") notified = true;
    });
    await app.inject({
      method: "POST",
      url: "/api/auth/sign-out",
      headers: { origin, cookie: bob.cookie },
      payload: {},
    });
    const closed = new Promise<number>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Revoked socket not closed")),
        3000,
      );
      revokedSocket.on("close", (code) => {
        clearTimeout(timer);
        resolve(code);
      });
    });
    await call(alice, "POST", `/conversations/${directId}/messages`, {
      body: "After logout",
      clientId: randomUUID(),
    });
    assert.equal(await closed, 1008);
    assert.equal(notified, false);
    const login = await app.inject({
      method: "POST",
      url: "/api/auth/sign-in/email",
      headers: { origin },
      payload: { email: bob.email, password: bob.password },
    });
    assert.equal(login.statusCode, 200);
    bob.cookie = (
      Array.isArray(login.headers["set-cookie"])
        ? login.headers["set-cookie"]
        : [login.headers["set-cookie"]]
    )
      .filter(Boolean)
      .map((v) => String(v).split(";")[0])
      .join("; ");
    const race = await Promise.all([
      call(alice, "PATCH", `/teams/${teamId}/members/${alice.id}`, {
        role: "member",
      }),
      call(bob, "PATCH", `/teams/${teamId}/members/${bob.id}`, {
        role: "member",
      }),
    ]);
    assert.deepEqual(race.map((r) => r.statusCode).sort(), [200, 409]);
    const options = await call(
      alice,
      "GET",
      `/conversations/${id}/mention-options?q=`,
    );
    assert.equal(options.statusCode, 200, options.body);
    assert.ok(
      options.json().some((item: { id: string }) => item.id === "team"),
    );
    assert.ok(
      options.json().some((item: { id: string }) => item.id === bob.id),
    );
    assert.ok(
      !options.json().some((item: { id: string }) => item.id === carol.id),
    );
    const mentionInput = {
      body: "@fake",
      clientId: randomUUID(),
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "chatMention", attrs: { id: bob.id, label: "fake" } },
            ],
          },
        ],
      },
    };
    const mentioned = await call(
      alice,
      "POST",
      `/conversations/${id}/messages`,
      mentionInput,
    );
    assert.equal(mentioned.statusCode, 200, mentioned.body);
    assert.equal(
      (
        await call(
          alice,
          "GET",
          `/conversations/${id}/messages/${mentioned.json().id}`,
        )
      ).json().body,
      "@Bob",
    );
    assert.equal(
      (
        await call(alice, "POST", `/conversations/${id}/messages`, mentionInput)
      ).json().id,
      mentioned.json().id,
    );
    assert.equal(
      (
        await pool.query(
          "SELECT count(*)::int AS count FROM mentions WHERE message_id=$1 AND user_id=$2",
          [mentioned.json().id, bob.id],
        )
      ).rows[0].count,
      1,
    );
    assert.equal(
      (
        await call(alice, "POST", `/conversations/${id}/messages`, {
          ...mentionInput,
          clientId: randomUUID(),
          content: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [
                  {
                    type: "chatMention",
                    attrs: { id: carol.id, label: "Carol" },
                  },
                ],
              },
            ],
          },
        })
      ).statusCode,
      400,
    );
    assert.equal(
      (
        await call(alice, "POST", `/conversations/${directId}/messages`, {
          ...mentionInput,
          clientId: randomUUID(),
          content: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [
                  { type: "chatMention", attrs: { id: "team", label: "team" } },
                ],
              },
            ],
          },
        })
      ).statusCode,
      400,
    );
    const teamMention = await call(
      alice,
      "POST",
      `/conversations/${id}/messages`,
      {
        body: "@team",
        clientId: randomUUID(),
        content: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "chatMention", attrs: { id: "team", label: "team" } },
              ],
            },
          ],
        },
      },
    );
    assert.equal(teamMention.statusCode, 200, teamMention.body);
    assert.equal(
      (
        await pool.query(
          "SELECT count(*)::int AS count FROM mentions WHERE message_id=$1",
          [teamMention.json().id],
        )
      ).rows[0].count,
      2,
    );
    const privatePage = await app.inject({
      method: "POST",
      url: "/api/pages",
      headers: { origin, cookie: alice.cookie },
      payload: { title: "Private resource plan" },
    });
    assert.equal(privatePage.statusCode, 200, privatePage.body);
    const pageLinks = await call(
      alice,
      "GET",
      `/conversations/${id}/resources?type=page&q=resource`,
    );
    assert.equal(pageLinks.statusCode, 200, pageLinks.body);
    assert.ok(
      pageLinks
        .json()
        .some((item: { id: string }) => item.id === privatePage.json().id),
    );
    assert.ok(
      !(
        await call(
          bob,
          "GET",
          `/conversations/${id}/resources?type=page&q=resource`,
        )
      )
        .json()
        .some((item: { id: string }) => item.id === privatePage.json().id),
    );
    assert.equal(
      (
        await app.inject({
          method: "GET",
          url: `/api/pages/${privatePage.json().id}`,
          headers: { cookie: bob.cookie },
        })
      ).statusCode,
      404,
    );
    const resourceTicket = await app.inject({
      method: "POST",
      url: `/api/sprints/teams/${teamId}/tickets`,
      headers: { origin, cookie: alice.cookie },
      payload: { title: "Resource linking check" },
    });
    assert.equal(resourceTicket.statusCode, 200, resourceTicket.body);
    const ticketLinks = await call(
      bob,
      "GET",
      `/conversations/${id}/resources?type=ticket&q=Resource`,
    );
    assert.equal(ticketLinks.statusCode, 200, ticketLinks.body);
    assert.ok(ticketLinks.json().length > 0);
    assert.ok(ticketLinks.json()[0].href.startsWith("/sprints/tickets?team="));
    assert.equal(
      (
        await call(
          carol,
          "GET",
          `/conversations/${id}/resources?type=ticket&q=Resource`,
        )
      ).statusCode,
      404,
    );
    const remaining = (
      await pool.query(
        "SELECT user_id FROM team_members WHERE team_id=$1 AND role='admin'",
        [teamId],
      )
    ).rows;
    assert.equal(remaining.length, 1);
    const admin = people.find((p) => p.id === remaining[0].user_id)!;
    assert.equal(
      (await call(admin, "DELETE", `/teams/${teamId}`)).statusCode,
      200,
    );
    assert.equal(
      (await call(alice, "GET", `/conversations/${id}/messages`)).statusCode,
      404,
    );
    assert.equal(
      (
        await pool.query("SELECT 1 FROM messages WHERE conversation_id=$1", [
          id,
        ])
      ).rowCount,
      0,
    );
  } finally {
    if (people.length) {
      await pool.query("DELETE FROM pages WHERE owner_id=ANY($1::text[])", [
        people.map((person) => person.id),
      ]);
      await pool.query("DELETE FROM teams WHERE created_by=ANY($1::text[])", [
        people.map((p) => p.id),
      ]);
      await pool.query("DELETE FROM conversations WHERE id=ANY($1::uuid[])", [
        conversations,
      ]);
      await pool.query('DELETE FROM "user" WHERE id=ANY($1::text[])', [
        people.map((p) => p.id),
      ]);
    }
    await app.close();
    await pool.end();
  }
});
