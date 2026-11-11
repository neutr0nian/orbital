import { migrate } from "drizzle-orm/node-postgres/migrator";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || !new URL(testUrl).pathname.endsWith("_test"))
  throw new Error("Dedicated test database required.");
process.env.DATABASE_URL = testUrl;
const { db, pool } = await import("@teamspace/db");
const { createApp } = await import("./app.js");
const { createNotification } = await import("./notifications.js");
test("notification persistence, recipient isolation, retries, cursors, read state, revocation, and realtime", async () => {
  await migrate(db, {
    migrationsFolder: fileURLToPath(
      new URL("../../../packages/db/migrations", import.meta.url),
    ),
  });
  const app = await createApp({ allowTestSignup: true });
  const origin = process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173";
  const users: { id: string; email: string; cookie: string }[] = [];
  const chats: string[] = [];
  try {
    for (const name of ["Notify Alice", "Notify Bob", "Notify Carol"]) {
      const email = `notify-${randomUUID()}@example.test`;
      const r = await app.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers: { origin },
        remoteAddress: `127.0.0.${users.length + 20}`,
        payload: { name, email, password: `Test-${randomUUID()}` },
      });
      assert.equal(r.statusCode, 200, r.body);
      const cookies = r.headers["set-cookie"];
      users.push({
        id: r.json().user.id,
        email,
        cookie: (Array.isArray(cookies) ? cookies : [cookies])
          .filter(Boolean)
          .map((v) => String(v).split(";")[0])
          .join("; "),
      });
    }
    const [a, b, c] = users;
    async function call(
      user: typeof a | undefined,
      method: "GET" | "POST" | "DELETE",
      url: string,
      payload?: unknown,
    ) {
      return app.inject({
        method,
        url,
        headers: { origin, ...(user ? { cookie: user.cookie } : {}) },
        ...(payload ? { payload } : {}),
      });
    }
    async function inbox(user: typeof a, before?: string) {
      const r = await call(
        user,
        "GET",
        `/api/notifications${before ? `?before=${before}` : ""}`,
      );
      assert.equal(r.statusCode, 200, r.body);
      return r.json<{
        items: { id: string; preview: string; teamName: string | null }[];
        unreadCount: number;
        nextCursor: string | null;
      }>();
    }
    assert.equal(
      (await call(undefined, "GET", "/api/notifications")).statusCode,
      401,
    );
    assert.equal(
      (await call(a, "GET", "/api/notifications?before=invalid")).statusCode,
      400,
    );
    const direct = await call(a, "POST", "/api/chat/direct", {
      email: b.email,
    });
    assert.equal(direct.statusCode, 200, direct.body);
    const id = direct.json().id;
    chats.push(id);
    const socket = await app.injectWS("/api/notifications/events", {
      headers: { origin, cookie: b.cookie },
    });
    let signals = 0;
    socket.on("message", (raw) => {
      if (JSON.parse(String(raw)).type === "notifications:changed") signals++;
    });
    async function send(chat: string, body: string, clientId = randomUUID()) {
      const r = await call(
        a,
        "POST",
        `/api/chat/conversations/${chat}/messages`,
        { body, clientId },
      );
      assert.equal(r.statusCode, 200, r.body);
      return r.json().id as string;
    }
    async function chatUnread(user: typeof a, conversationId: string) {
      const response = await call(user, "GET", "/api/chat/conversations");
      assert.equal(response.statusCode, 200, response.body);
      return response
        .json()
        .find((chat: { id: string }) => chat.id === conversationId)
        ?.unreadCount;
    }
    const retryId = randomUUID();
    const messageId = await send(id, "First notification", retryId);
    await send(id, "First notification", retryId);
    assert.equal((await inbox(a)).unreadCount, 0);
    assert.equal((await inbox(c)).items.length, 0);
    let bob = await inbox(b);
    assert.equal(bob.unreadCount, 1);
    assert.equal(await chatUnread(a, id), 0, "own sent messages do not count");
    assert.equal(
      await chatUnread(b, id),
      1,
      "retries count a message only once",
    );
    assert.equal(
      await chatUnread(c, id),
      undefined,
      "non-members cannot see a count",
    );
    assert.equal(bob.items.length, 1);
    assert.equal(bob.items[0].preview, "First notification");
    const first = bob.items[0].id;
    assert.equal(
      (
        await call(c, "POST", "/api/notifications/messages/read", {
          messageIds: [messageId],
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (await inbox(b)).unreadCount,
      1,
      "another user cannot acknowledge the recipient's messages",
    );
    assert.equal(
      (
        await call(b, "POST", "/api/notifications/messages/read", {
          messageIds: ["invalid"],
        })
      ).statusCode,
      400,
    );
    assert.equal(
      (
        await call(undefined, "POST", "/api/notifications/messages/read", {
          messageIds: [messageId],
        })
      ).statusCode,
      401,
    );
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/api/notifications/messages/read",
          headers: { cookie: b.cookie, origin: "https://example.test" },
          payload: { messageIds: [messageId] },
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await call(b, "POST", "/api/notifications/messages/read", {
          messageIds: [messageId, messageId],
        })
      ).statusCode,
      200,
    );
    assert.equal((await inbox(b)).unreadCount, 0);
    assert.equal(
      await chatUnread(b, id),
      0,
      "reading visible messages clears the chat counter",
    );
    const clearedInbox = await call(b, "GET", "/api/notifications?unread=1");
    assert.equal(clearedInbox.statusCode, 200, clearedInbox.body);
    assert.equal(
      clearedInbox.json().items.length,
      0,
      "read notifications disappear from the active inbox",
    );

    const reply = await call(
      a,
      "POST",
      `/api/chat/conversations/${id}/messages`,
      {
        body: "Unseen thread reply",
        clientId: randomUUID(),
        parentMessageId: messageId,
      },
    );
    assert.equal(reply.statusCode, 200, reply.body);
    const replyInbox = await call(b, "GET", "/api/notifications?unread=1");
    assert.equal(replyInbox.json().items[0].parentMessageId, messageId);

    assert.equal((await inbox(b)).unreadCount, 1);
    assert.equal(
      await chatUnread(b, id),
      1,
      "thread replies count as pending messages",
    );
    await call(b, "POST", "/api/notifications/messages/read", {
      messageIds: [messageId],
    });
    assert.equal(
      (await inbox(b)).unreadCount,
      1,
      "viewing a root does not clear an unseen reply",
    );
    await call(b, "POST", "/api/notifications/messages/read", {
      messageIds: [reply.json().id],
    });
    assert.equal((await inbox(b)).unreadCount, 0);

    assert.equal(
      (await call(c, "POST", `/api/notifications/${first}/read`, {}))
        .statusCode,
      404,
    );
    assert.equal(
      (await call(c, "POST", "/api/notifications/read-all", { through: first }))
        .statusCode,
      404,
    );
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: `/api/notifications/${first}/read`,
          headers: { cookie: b.cookie, origin: "https://example.test" },
          payload: {},
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (await call(b, "POST", `/api/notifications/${first}/read`, {}))
        .statusCode,
      200,
    );
    assert.equal(
      (await call(b, "POST", `/api/notifications/${first}/read`, {}))
        .statusCode,
      200,
    );
    assert.equal((await inbox(b)).unreadCount, 0);
    for (let i = 0; i < 32; i++) await send(id, `Batch ${i}`);
    bob = await inbox(b);
    assert.equal(bob.items.length, 30);
    assert.ok(bob.nextCursor);
    assert.equal(bob.unreadCount, 32);
    const older = await inbox(b, bob.nextCursor);
    assert.equal(older.items.length, 4);
    assert.equal(older.nextCursor, null);
    assert.equal(
      new Set([...bob.items, ...older.items].map((n) => n.id)).size,
      34,
    );
    const watermark = bob.items[0].id;
    await send(id, "After watermark");
    assert.equal(
      (
        await call(b, "POST", "/api/notifications/read-all", {
          through: watermark,
        })
      ).statusCode,
      200,
    );
    assert.equal((await inbox(b)).unreadCount, 1);
    const team = await call(a, "POST", "/api/chat/teams", {
      name: "Notify Team",
    });
    assert.equal(team.statusCode, 200, team.body);
    const { id: teamChat, teamId } = team.json();
    chats.push(teamChat);
    await call(a, "POST", `/api/chat/teams/${teamId}/members`, {
      email: b.email,
    });
    await send(teamChat, "Private Team message");
    assert.equal(await chatUnread(b, teamChat), 1);
    assert.equal((await inbox(b)).unreadCount, 2);
    await call(a, "DELETE", `/api/chat/teams/${teamId}/members/${b.id}`);
    bob = await inbox(b);
    assert.equal(
      await chatUnread(b, teamChat),
      undefined,
      "revoked Team membership removes its counter",
    );
    assert.equal(bob.unreadCount, 1);
    assert.ok(!bob.items.some((n) => n.teamName));
    // The reusable writer participates in its caller's rollback.
    const tx = await pool.connect();
    const rollbackKey = `rollback-${randomUUID()}`;
    try {
      await tx.query("BEGIN");
      await createNotification(tx, {
        key: rollbackKey,
        kind: "message.created",
        actorId: a.id,
        resourceType: "message",
        resourceId: messageId,
        conversationId: id,
        messageId,
        recipients: [b.id, b.id, a.id],
      });
      await tx.query("ROLLBACK");
    } finally {
      tx.release();
    }
    assert.equal(
      (
        await pool.query(
          "SELECT 1 FROM notification_events WHERE event_key=$1",
          [rollbackKey],
        )
      ).rowCount,
      0,
    );
    assert.ok(signals > 0);
    const closed = new Promise<number>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Notification socket not revoked")),
        3000,
      );
      socket.on("close", (code) => {
        clearTimeout(timer);
        resolve(code);
      });
    });
    assert.equal(
      (await call(b, "POST", "/api/auth/sign-out", {})).statusCode,
      200,
    );
    assert.equal(await closed, 1008);
    await pool.query("DELETE FROM conversations WHERE id=$1", [id]);
    assert.equal(
      (
        await pool.query(
          "SELECT 1 FROM notification_events WHERE conversation_id=$1",
          [id],
        )
      ).rowCount,
      0,
    );
  } finally {
    if (users.length) {
      await pool.query("DELETE FROM teams WHERE created_by=ANY($1::text[])", [
        users.map((u) => u.id),
      ]);
      await pool.query("DELETE FROM conversations WHERE id=ANY($1::uuid[])", [
        chats,
      ]);
      await pool.query('DELETE FROM "user" WHERE id=ANY($1::text[])', [
        users.map((u) => u.id),
      ]);
    }
    await app.close();
    await pool.end();
  }
});
